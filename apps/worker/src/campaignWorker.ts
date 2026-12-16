import { fileURLToPath } from "node:url";
import { Worker } from "bullmq";
import { Redis } from "ioredis";
import { prisma, reserveCampaignEmailSend } from "@direconnect/db";
import {
  CAMPAIGN_EMAIL_SAFETY_LIMITS,
  getCampaignEligibility,
  isSkippedBeforeSendReason,
  isCampaignSenderApproved,
} from "@direconnect/validation";
import { workerEnv } from "./config/env.js";
import { sendMessage } from "./services/messageSender.js";
import {
  buildCampaignEmailHtml,
  renderPersonalizedText,
} from "./services/emailTemplate.js";
import { initSentry, Sentry } from "./lib/sentry.js";

initSentry();

export type SendCampaignJobData = {
  campaignId: string;
  attemptId?: string;
  businessId: string;
  ownerId: string;
};

export type SendTestCampaignJobData = SendCampaignJobData & {
  recipientEmail: string;
};

type CampaignJobDependencies = {
  db?: typeof prisma;
  reserveEmail?: typeof reserveCampaignEmailSend;
  resume?: boolean;
  messageSender?: typeof sendMessage;
  emailHtmlBuilder?: typeof buildCampaignEmailHtml;
  appUrl?: string;
  now?: () => Date;
};

type CampaignJobResult =
  | {
      processed: true;
      sentCount: number;
      failedCount: number;
      skippedCount: number;
    }
  | {
      processed: false;
      reason: string;
    };

export async function processCampaignJob(
  data: SendCampaignJobData,
  dependencies: CampaignJobDependencies = {},
): Promise<CampaignJobResult> {
  const { campaignId, businessId, ownerId } = data;
  const db = dependencies.db ?? prisma;
  const messageSender = dependencies.messageSender ?? sendMessage;
  const emailHtmlBuilder =
    dependencies.emailHtmlBuilder ?? buildCampaignEmailHtml;
  const appUrl = (dependencies.appUrl ?? workerEnv.appUrl).replace(/\/+$/, "");
  const now = dependencies.now ?? (() => new Date());

  const attemptId = data.attemptId ?? null;
  const reserveEmail = dependencies.reserveEmail ?? reserveCampaignEmailSend;
  const campaign = await db.campaign.findFirst({
    where: {
      id: campaignId,
      businessId,
      ownerId,
      status: "QUEUED",
      attemptId,
    },
    include: {
      business: true,
      recipientSnapshots: {
        orderBy: {
          createdAt: "asc",
        },
      },
    },
  });

  if (!campaign) {
    console.log("Campaign not found or not QUEUED. Skipping.");

    return {
      processed: false,
      reason: "Campaign not found or not QUEUED",
    };
  }

  const activeCampaign = campaign;

  // The first delivery and cancellation compete for the same unclaimed row.
  // Only BullMQ redelivery of this same attempt may resume after a crash.
  const fence = {
    id: campaignId,
    ownerId,
    businessId,
    attemptId,
    status: "QUEUED" as const,
  };
  const claimedAt = now();
  const claim = await db.campaign.updateMany({
    where: {
      ...fence,
      claimedAt: dependencies.resume ? campaign.claimedAt : null,
    },
    data: {
      claimedAt,
      attemptHistory: {
        push: { event: "started", attemptId, at: claimedAt.toISOString() },
      },
    },
  });
  if (!claim.count)
    return {
      processed: false,
      reason: "Campaign attempt cancelled or already claimed",
    };

  const eligibleRecipientCount = campaign.recipientSnapshots.filter(
    (snapshot) => snapshot.eligible,
  ).length;

  const requiresApprovedSender =
    workerEnv.nodeEnv === "production" || workerEnv.messageMode === "resend";
  const senderApproved = isCampaignSenderApproved(
    ownerId,
    workerEnv.campaignSenderAllowlist,
  );

  let campaignBlockReason: string | null = null;
  if (campaign.channel === "SMS") {
    campaignBlockReason = "SMS campaigns are temporarily disabled.";
  } else if (
    workerEnv.nodeEnv === "production" &&
    workerEnv.messageMode !== "resend"
  ) {
    campaignBlockReason =
      "Production campaign delivery requires MESSAGE_MODE=resend.";
  } else if (requiresApprovedSender && !senderApproved) {
    campaignBlockReason =
      "Campaign sender is not approved for live email delivery.";
  } else if (
    eligibleRecipientCount >
    CAMPAIGN_EMAIL_SAFETY_LIMITS.maxRecipientsPerCampaign
  ) {
    campaignBlockReason = `Campaign exceeds the ${CAMPAIGN_EMAIL_SAFETY_LIMITS.maxRecipientsPerCampaign}-recipient safety limit.`;
  }

  const existingLogs = await db.messageLog.findMany({
    where: { campaignId, businessId, ownerId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    distinct: ["customerId"],
  });
  const retryLogIds = new Set(campaign.retryLogIds);
  const latestLogByCustomer = new Map(
    existingLogs.map((log) => [log.customerId, log]),
  );

  let sentCount = 0;
  let failedCount = 0;
  let skippedCount = 0;

  async function saveMessageLog(
    customerId: string,
    data: {
      recipient: string;
      providerMessageId?: string;
      status: "PENDING" | "SENT" | "FAILED";
      errorMessage: string | null;
      sentAt: Date | null;
    },
  ) {
    const existing = latestLogByCustomer.get(customerId);
    if (existing) {
      await db.messageLog.update({ where: { id: existing.id }, data });
      latestLogByCustomer.set(customerId, { ...existing, ...data });
      return;
    }

    const created = await db.messageLog.create({
      data: {
        attemptId,
        ownerId: activeCampaign.ownerId,
        businessId: activeCampaign.businessId,
        campaignId: activeCampaign.id,
        customerId,
        channel: activeCampaign.channel,
        ...data,
      },
    });
    if (created) latestLogByCustomer.set(customerId, created);
  }

  for (const snapshot of campaign.recipientSnapshots) {
    const priorLog = latestLogByCustomer.get(snapshot.customerId);
    if (priorLog?.status === "SENT") {
      sentCount += 1;
      continue;
    }
    if (priorLog?.status === "FAILED" && retryLogIds.has(priorLog.id)) {
      // A manual retry creates a new log. Automatic retries reuse their reservation.
      latestLogByCustomer.delete(snapshot.customerId);
    } else if (priorLog?.status === "FAILED") {
      if (isSkippedBeforeSendReason(priorLog.errorMessage)) skippedCount += 1;
      else failedCount += 1;
      continue;
    }

    if (!snapshot.eligible) {
      skippedCount += 1;
      await saveMessageLog(snapshot.customerId, {
        recipient: snapshot.recipient ?? "MISSING",
        status: "FAILED",
        errorMessage:
          snapshot.reason ?? "Customer was not eligible at queue time",
        sentAt: null,
      });
      continue;
    }

    if (campaignBlockReason) {
      failedCount += 1;
      await saveMessageLog(snapshot.customerId, {
        recipient: snapshot.recipient ?? "MISSING",
        status: "FAILED",
        errorMessage: campaignBlockReason,
        sentAt: null,
      });
      continue;
    }
    const currentCustomer = await db.customer.findFirst({
      where: { id: snapshot.customerId, businessId, ownerId },
    });
    if (!currentCustomer || !currentCustomer.email) {
      skippedCount += 1;
      await saveMessageLog(snapshot.customerId, {
        recipient: currentCustomer?.email ?? snapshot.recipient ?? "MISSING",
        status: "FAILED",
        errorMessage: currentCustomer
          ? "Customer has no EMAIL recipient"
          : "Customer record is unavailable; refusing to send",
        sentAt: null,
      });
      continue;
    }

    const eligibility = getCampaignEligibility(campaign, currentCustomer);
    const skipReason = currentCustomer.unsubscribedAt
      ? "Customer has unsubscribed"
      : !currentCustomer.emailOptIn
        ? "Customer has not opted in to EMAIL"
        : currentCustomer.email.trim().toLowerCase() !==
            snapshot.recipient?.trim().toLowerCase()
          ? "Customer email address changed"
          : eligibility.reason;
    if (skipReason) {
      skippedCount += 1;
      await saveMessageLog(snapshot.customerId, {
        recipient: snapshot.recipient ?? "MISSING",
        status: "FAILED",
        errorMessage: skipReason,
        sentAt: null,
      });
      continue;
    }

    const unsubscribeToken =
      currentCustomer.unsubscribeToken ?? snapshot.unsubscribeTokenAtQueue;
    const unsubscribeLink = unsubscribeToken
      ? `${appUrl}/api/unsubscribe/${unsubscribeToken}`
      : null;

    const personalizedSubject = renderPersonalizedText(campaign.title, {
      firstName: currentCustomer.firstName,
      businessName: campaign.business.name,
    });
    const personalizedBody = renderPersonalizedText(campaign.message, {
      firstName: currentCustomer.firstName,
      businessName: campaign.business.name,
    });

    const messageWithUnsubscribe =
      campaign.channel === "EMAIL" && unsubscribeLink
        ? `${personalizedBody}\n\nUnsubscribe: ${unsubscribeLink}`
        : personalizedBody;

    const htmlMessage =
      campaign.channel === "EMAIL"
        ? emailHtmlBuilder({
            businessName: campaign.business.name,
            campaignTitle: personalizedSubject,
            message: personalizedBody,
            unsubscribeLink,
            website: campaign.business.website,
          })
        : undefined;

    const reservation = await reserveEmail({
      attemptId,
      ownerId: activeCampaign.ownerId,
      businessId: activeCampaign.businessId,
      campaignId: activeCampaign.id,
      customerId: snapshot.customerId,
      recipient: currentCustomer.email,
      now: now(),
      limits: {
        perAccount: CAMPAIGN_EMAIL_SAFETY_LIMITS.maxEmailsPerAccountPer24Hours,
        perPlatform:
          CAMPAIGN_EMAIL_SAFETY_LIMITS.maxEmailsPerPlatformPer24Hours,
        perRecipient:
          CAMPAIGN_EMAIL_SAFETY_LIMITS.maxEmailsPerRecipientPer24Hours,
      },
    });

    latestLogByCustomer.set(snapshot.customerId, reservation.log);

    if (reservation.status === "already-sent") {
      sentCount += 1;
      continue;
    }

    if (reservation.status === "blocked") {
      failedCount += 1;
      console.warn("Campaign recipient blocked by sending limits", {
        campaignId: activeCampaign.id,
        ownerId: activeCampaign.ownerId,
        reason: reservation.reason,
      });
      continue;
    }

    // Quota reservation can wait behind another sender's transaction. Fence the
    // exact customer version and campaign claim once more before calling mail.
    const unchanged = await db.customer.findFirst({
      where: {
        id: snapshot.customerId,
        ownerId,
        businessId,
        updatedAt: currentCustomer.updatedAt,
        email: currentCustomer.email,
        emailOptIn: true,
        unsubscribedAt: null,
        business: { campaigns: { some: { ...fence, claimedAt } } },
      },
      select: { id: true },
    });
    if (!unchanged) {
      skippedCount++;
      await saveMessageLog(snapshot.customerId, {
        recipient: currentCustomer.email,
        status: "FAILED",
        errorMessage: "Customer details changed during reservation",
        sentAt: null,
      });
      continue;
    }

    const sendResult = await messageSender({
      channel: "EMAIL",
      recipient: currentCustomer.email,
      subject: personalizedSubject,
      message: messageWithUnsubscribe,
      idempotencyKey: attemptId
        ? `campaign-${attemptId}-customer-${snapshot.customerId}`
        : `campaign-${campaign.id}-customer-${snapshot.customerId}-recipient-${currentCustomer.email}`,
      ...(campaign.business.email ? { replyTo: campaign.business.email } : {}),
      ...(htmlMessage ? { htmlMessage } : {}),
      ...(unsubscribeLink ? { unsubscribeLink } : {}),
    });

    if (!sendResult.success && sendResult.retryable) {
      await saveMessageLog(snapshot.customerId, {
        recipient: currentCustomer.email,
        status: "PENDING",
        errorMessage:
          sendResult.errorMessage ?? "Temporary email provider error",
        sentAt: null,
      });

      const error = new Error(
        sendResult.errorMessage ?? "Temporary email provider error",
      ) as Error & {
        retryAfterMs?: number;
      };
      if (sendResult.retryAfterMs !== undefined)
        error.retryAfterMs = sendResult.retryAfterMs;
      throw error;
    }

    if (sendResult.success) sentCount += 1;
    else failedCount += 1;

    await saveMessageLog(snapshot.customerId, {
      recipient: currentCustomer.email,
      ...(sendResult.success && sendResult.providerMessageId
        ? { providerMessageId: sendResult.providerMessageId }
        : {}),
      status: sendResult.success ? "SENT" : "FAILED",
      errorMessage: sendResult.errorMessage ?? null,
      sentAt: sendResult.success ? now() : null,
    });
  }

  await db.campaign.updateMany({
    where: { ...fence, claimedAt },
    data: {
      status: failedCount > 0 ? "FAILED" : "SENT",
      attemptHistory: {
        push: {
          event: failedCount > 0 ? "failed" : "sent",
          attemptId,
          at: now().toISOString(),
        },
      },
    },
  });

  return {
    processed: true,
    sentCount,
    failedCount,
    skippedCount,
  };
}

export async function processTestCampaignJob(
  data: SendTestCampaignJobData,
  dependencies: CampaignJobDependencies = {},
): Promise<{ sent: boolean; errorMessage?: string }> {
  const { campaignId, businessId, ownerId, recipientEmail } = data;
  const db = dependencies.db ?? prisma;
  const messageSender = dependencies.messageSender ?? sendMessage;
  const emailHtmlBuilder =
    dependencies.emailHtmlBuilder ?? buildCampaignEmailHtml;

  const campaign = await db.campaign.findFirst({
    where: {
      id: campaignId,
      businessId,
      ownerId,
      channel: "EMAIL",
    },
    include: {
      business: true,
    },
  });

  if (!campaign) {
    return { sent: false, errorMessage: "Campaign not found" };
  }

  const requiresApprovedSender =
    workerEnv.nodeEnv === "production" || workerEnv.messageMode === "resend";
  const senderApproved = isCampaignSenderApproved(
    ownerId,
    workerEnv.campaignSenderAllowlist,
  );
  if (requiresApprovedSender && !senderApproved) {
    return {
      sent: false,
      errorMessage: "Campaign sender is not approved for live email delivery.",
    };
  }

  const previewTitle = renderPersonalizedText(campaign.title, {
    firstName: "Alex",
    businessName: campaign.business.name,
  });
  const previewBody = renderPersonalizedText(campaign.message, {
    firstName: "Alex",
    businessName: campaign.business.name,
  });

  const htmlMessage = emailHtmlBuilder({
    businessName: campaign.business.name,
    campaignTitle: previewTitle,
    message: previewBody,
    unsubscribeLink: null,
    website: campaign.business.website,
  });

  const sendResult = await messageSender({
    channel: "EMAIL",
    recipient: recipientEmail,
    subject: `[Test] ${previewTitle}`,
    message: previewBody,
    ...(campaign.business.email ? { replyTo: campaign.business.email } : {}),
    htmlMessage,
  });

  return sendResult.success
    ? { sent: true }
    : {
        sent: false,
        errorMessage: sendResult.errorMessage ?? "Test send failed",
      };
}

export function startCampaignWorker() {
  const connection = new Redis(workerEnv.redisUrl, {
    maxRetriesPerRequest: null,
  });

  const worker = new Worker<SendCampaignJobData | SendTestCampaignJobData>(
    "campaign-send",
    async (job) => {
      console.log(`Received job ${job.id}: ${job.name}`);
      if (job.name === "send-test-campaign") {
        await processTestCampaignJob(job.data as SendTestCampaignJobData);
        return;
      }
      await processCampaignJob(job.data, { resume: job.attemptsStarted > 1 });
    },
    {
      connection,
      concurrency: 1,
      settings: {
        backoffStrategy: (attemptsMade, _type, error) => {
          const retryAfterMs = (error as Error & { retryAfterMs?: number })
            .retryAfterMs;
          const exponentialDelay = 5000 * 2 ** Math.max(attemptsMade - 1, 0);
          return Math.max(exponentialDelay, retryAfterMs ?? 0);
        },
      },
    },
  );

  worker.on("completed", (job) => {
    console.log(`Job completed: ${job.id}`);
  });

  worker.on("failed", async (job, error) => {
    console.error(`Job failed: ${job?.id}`, error);

    Sentry.captureException(error, {
      tags: {
        worker: "campaign-send",
        jobName: job?.name ?? "unknown",
      },
      extra: {
        jobId: job?.id,
        campaignId: job?.data.campaignId,
      },
    });

    if (
      job &&
      job.name === "send-campaign" &&
      job.attemptsMade >= (job.opts.attempts ?? 1)
    ) {
      try {
        const { campaignId, businessId, ownerId, attemptId = null } = job.data;
        await prisma.$transaction(async (tx) => {
          const failed = await tx.campaign.updateMany({
            where: {
              id: campaignId,
              businessId,
              ownerId,
              attemptId,
              status: "QUEUED",
            },
            data: {
              status: "FAILED",
              attemptHistory: {
                push: {
                  event: "failed",
                  attemptId,
                  at: new Date().toISOString(),
                },
              },
            },
          });
          if (failed.count)
            await tx.messageLog.updateMany({
              where: {
                campaignId,
                businessId,
                ownerId,
                attemptId,
                status: "PENDING",
              },
              data: { status: "FAILED", errorMessage: error.message },
            });
        });
      } catch (updateError) {
        Sentry.captureException(updateError);
      }
    }
  });

  process.once("SIGTERM", () => {
    void worker.close().finally(() => connection.quit());
  });

  process.once("SIGINT", () => {
    void worker.close().finally(() => connection.quit());
  });

  console.log("Campaign worker is running and waiting for jobs...");

  return worker;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startCampaignWorker();
}
