import { randomUUID } from "node:crypto";
import { Router } from "express";
import {
  getCampaignQueue,
  enqueueAttempt,
  campaignJobId,
} from "../lib/campaignQueue.js";
import { prisma } from "@direconnect/db";
import {
  CAMPAIGN_EMAIL_SAFETY_LIMITS,
  getCampaignEligibility,
  createCampaignSchema,
  isSkippedBeforeSendReason,
  isCampaignSenderApproved,
  updateCampaignSchema,
} from "@direconnect/validation";
import { validate } from "../middleware/validate.js";
import { requireAuth } from "../middleware/requireAuth.js";
import type { AuthenticatedRequest } from "../middleware/requireAuth.js";
import { apiEnv } from "../config/env.js";
import { parsePagination } from "../lib/pagination.js";

function getParam(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function countByReason<T>(
  items: T[],
  getReason: (item: T) => string | null,
  fallbackReason: string,
): Record<string, number> {
  return items.reduce<Record<string, number>>((acc, item) => {
    const reason = getReason(item) ?? fallbackReason;
    acc[reason] = (acc[reason] ?? 0) + 1;
    return acc;
  }, {});
}

export function createCampaignRouter(
  db: typeof prisma = prisma,
  authMiddleware = requireAuth,
  queue?: Partial<Pick<ReturnType<typeof getCampaignQueue>, "add" | "getJob">> &
    Pick<ReturnType<typeof getCampaignQueue>, "add">,
) {
  const campaignRouter = Router({ mergeParams: true });

  async function verifyBusinessOwnership(businessId: string, ownerId: string) {
    return db.business.findUnique({
      where: {
        id_ownerId: {
          id: businessId,
          ownerId,
        },
      },
    });
  }

  campaignRouter.get(
    "/",
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      const pagination = parsePagination(req.query);
      if ("error" in pagination) {
        return res.status(400).json({ error: pagination.error });
      }

      const business = await verifyBusinessOwnership(businessId, req.user!.id);

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const where = {
        businessId,
        ownerId: req.user!.id,
      };

      if (pagination.paginated) {
        const [campaigns, total] = await Promise.all([
          db.campaign.findMany({
            where,
            orderBy: { createdAt: "desc" },
            skip: pagination.skip,
            take: pagination.take,
          }),
          db.campaign.count({ where }),
        ]);
        res.setHeader("X-Total-Count", String(total));
        return res.json(campaigns);
      }

      const campaigns = await db.campaign.findMany({
        where,
        orderBy: {
          createdAt: "desc",
        },
      });

      res.json(campaigns);
    },
  );

  campaignRouter.get(
    "/:campaignId",
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);
      const campaignId = getParam(req.params.campaignId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      if (!campaignId) {
        return res.status(400).json({ error: "Invalid campaign ID" });
      }

      const business = await verifyBusinessOwnership(businessId, req.user!.id);

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const campaign = await db.campaign.findFirst({
        where: {
          id: campaignId,
          businessId,
          ownerId: req.user!.id,
        },
      });

      if (!campaign) {
        return res.status(404).json({ error: "Campaign not found" });
      }

      res.json(campaign);
    },
  );

  campaignRouter.get(
    "/:campaignId/logs",
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);
      const campaignId = getParam(req.params.campaignId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      if (!campaignId) {
        return res.status(400).json({ error: "Invalid campaign ID" });
      }

      const business = await verifyBusinessOwnership(businessId, req.user!.id);

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const campaign = await db.campaign.findFirst({
        where: {
          id: campaignId,
          businessId,
          ownerId: req.user!.id,
        },
      });

      if (!campaign) {
        return res.status(404).json({ error: "Campaign not found" });
      }

      const pagination = parsePagination(req.query);
      if ("error" in pagination) {
        return res.status(400).json({ error: pagination.error });
      }

      const logWhere = {
        campaignId,
        businessId,
        ownerId: req.user!.id,
      };

      if (pagination.paginated) {
        const [logs, total] = await Promise.all([
          db.messageLog.findMany({
            where: logWhere,
            orderBy: { createdAt: "desc" },
            skip: pagination.skip,
            take: pagination.take,
          }),
          db.messageLog.count({ where: logWhere }),
        ]);
        res.setHeader("X-Total-Count", String(total));
        return res.json(logs);
      }

      const logs = await db.messageLog.findMany({
        where: logWhere,
        orderBy: {
          createdAt: "desc",
        },
      });

      res.json(logs);
    },
  );

  campaignRouter.get(
    "/:campaignId/preview",
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);
      const campaignId = getParam(req.params.campaignId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      if (!campaignId) {
        return res.status(400).json({ error: "Invalid campaign ID" });
      }

      const business = await verifyBusinessOwnership(businessId, req.user!.id);

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const campaign = await db.campaign.findFirst({
        where: {
          id: campaignId,
          businessId,
          ownerId: req.user!.id,
        },
      });

      if (!campaign) {
        return res.status(404).json({ error: "Campaign not found" });
      }

      const snapshots = await db.campaignRecipientSnapshot.findMany({
        where: {
          campaignId,
          businessId,
          ownerId: req.user!.id,
        },
        orderBy: {
          createdAt: "desc",
        },
      });

      let results;

      if (snapshots.length > 0) {
        results = snapshots.map((snapshot) => ({
          customerId: snapshot.customerId,
          recipient: snapshot.recipient,
          eligible: snapshot.eligible,
          reason: snapshot.reason,
        }));
      } else {
        const customers = await db.customer.findMany({
          where: {
            businessId,
            ownerId: req.user!.id,
          },
          orderBy: {
            createdAt: "desc",
          },
        });

        results = customers.map((customer) =>
          getCampaignEligibility(campaign, customer),
        );
      }

      const eligible = results.filter((result) => result.eligible);
      const skipped = results.filter((result) => !result.eligible);

      const skippedByReason = skipped.reduce<Record<string, number>>(
        (acc, result) => {
          const reason = result.reason ?? "Unknown reason";
          acc[reason] = (acc[reason] ?? 0) + 1;
          return acc;
        },
        {},
      );

      res.json({
        campaign: {
          id: campaign.id,
          title: campaign.title,
          channel: campaign.channel,
          targetAudience: campaign.targetAudience,
          status: campaign.status,
        },
        summary: {
          totalCustomers: results.length,
          eligibleCount: eligible.length,
          skippedCount: skipped.length,
          skippedByReason,
          isSnapshot: snapshots.length > 0,
        },
        eligible,
        skipped,
      });
    },
  );

  campaignRouter.get(
    "/:campaignId/analytics",
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);
      const campaignId = getParam(req.params.campaignId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      if (!campaignId) {
        return res.status(400).json({ error: "Invalid campaign ID" });
      }

      const business = await verifyBusinessOwnership(businessId, req.user!.id);

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const campaign = await db.campaign.findFirst({
        where: {
          id: campaignId,
          businessId,
          ownerId: req.user!.id,
        },
      });

      if (!campaign) {
        return res.status(404).json({ error: "Campaign not found" });
      }

      const snapshots = await db.campaignRecipientSnapshot.findMany({
        where: {
          campaignId,
          businessId,
          ownerId: req.user!.id,
        },
      });

      const logs = await db.messageLog.findMany({
        distinct: ["customerId"],
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        where: {
          campaignId,
          businessId,
          ownerId: req.user!.id,
        },
      });

      const hasSnapshot = snapshots.length > 0;

      const sentLogs = logs.filter((log) => log.status === "SENT");
      const pendingLogs = logs.filter((log) => log.status === "PENDING");

      let totalRecipientCount = 0;
      let eligibleCount = 0;
      let skippedBeforeSendCount = 0;
      let attemptedSendCount = 0;
      let failedDeliveryCount = 0;
      let skippedByReason: Record<string, number> = {};
      let failedByReason: Record<string, number> = {};

      if (hasSnapshot) {
        const eligibleSnapshots = snapshots.filter(
          (snapshot) => snapshot.eligible,
        );
        const skippedSnapshots = snapshots.filter(
          (snapshot) => !snapshot.eligible,
        );

        const eligibleCustomerIds = new Set(
          eligibleSnapshots.map((snapshot) => snapshot.customerId),
        );

        const failures = logs.filter(
          (log) =>
            log.status === "FAILED" && eligibleCustomerIds.has(log.customerId),
        );
        const deliveryFailedLogs = failures.filter(
          (log) => !isSkippedBeforeSendReason(log.errorMessage),
        );
        const deliverySkips = failures.filter((log) =>
          isSkippedBeforeSendReason(log.errorMessage),
        );

        totalRecipientCount = snapshots.length;
        eligibleCount = eligibleSnapshots.length - deliverySkips.length;
        skippedBeforeSendCount = skippedSnapshots.length + deliverySkips.length;
        failedDeliveryCount = deliveryFailedLogs.length;
        attemptedSendCount =
          sentLogs.length + failedDeliveryCount + pendingLogs.length;

        skippedByReason = countByReason(
          [
            ...skippedSnapshots,
            ...deliverySkips.map((log) => ({ reason: log.errorMessage })),
          ],
          (snapshot) => snapshot.reason,
          "Unknown skipped reason",
        );

        failedByReason = countByReason(
          deliveryFailedLogs,
          (log) => log.errorMessage,
          "Unknown send failure",
        );
      } else {
        const skippedLogs = logs.filter(
          (log) =>
            log.status === "FAILED" &&
            isSkippedBeforeSendReason(log.errorMessage),
        );

        const deliveryFailedLogs = logs.filter(
          (log) =>
            log.status === "FAILED" &&
            !isSkippedBeforeSendReason(log.errorMessage),
        );

        totalRecipientCount = logs.length;
        skippedBeforeSendCount = skippedLogs.length;
        failedDeliveryCount = deliveryFailedLogs.length;
        attemptedSendCount =
          sentLogs.length + failedDeliveryCount + pendingLogs.length;
        eligibleCount = attemptedSendCount;

        skippedByReason = countByReason(
          skippedLogs,
          (log) => log.errorMessage,
          "Unknown skipped reason",
        );

        failedByReason = countByReason(
          deliveryFailedLogs,
          (log) => log.errorMessage,
          "Unknown send failure",
        );
      }

      const sentCount = sentLogs.length;
      const pendingCount = pendingLogs.length;

      const sentRate =
        attemptedSendCount > 0
          ? Math.round((sentCount / attemptedSendCount) * 100)
          : null;

      res.json({
        campaign: {
          id: campaign.id,
          title: campaign.title,
          channel: campaign.channel,
          targetAudience: campaign.targetAudience,
          status: campaign.status,
        },
        summary: {
          analyticsSource: hasSnapshot ? "SNAPSHOT" : "LEGACY_LOGS",

          hasSnapshot,
          totalSnapshotCount: snapshots.length,
          totalRecipientCount,
          eligibleCount,
          skippedBeforeSendCount,

          attemptedSendCount,
          sentCount,
          failedDeliveryCount,
          pendingCount,
          totalLogCount: logs.length,
          sentRate,

          skippedByReason,
          failedByReason,
        },
      });
    },
  );

  campaignRouter.post(
    "/",
    authMiddleware,
    validate(createCampaignSchema),
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      const { title, message, channel, sendAt, targetAudience, targetTags } =
        req.body;

      const business = await verifyBusinessOwnership(businessId, req.user!.id);

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      if (channel === "SMS") {
        return res.status(422).json({
          error:
            "SMS campaigns are temporarily disabled. Create an email campaign instead.",
        });
      }

      const campaign = await db.campaign.create({
        data: {
          ownerId: req.user!.id,
          businessId,
          title,
          message,
          channel,
          sendAt: sendAt ? new Date(sendAt) : null,
          targetAudience: targetAudience ?? "ALL",
          targetTags: targetTags ?? [],
        },
      });

      res.status(201).json(campaign);
    },
  );

  campaignRouter.put(
    "/:campaignId",
    authMiddleware,
    validate(updateCampaignSchema),
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);
      const campaignId = getParam(req.params.campaignId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      if (!campaignId) {
        return res.status(400).json({ error: "Invalid campaign ID" });
      }

      const { title, message, channel, sendAt, targetAudience, targetTags } =
        req.body;

      const business = await verifyBusinessOwnership(businessId, req.user!.id);

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      if (channel === "SMS") {
        return res.status(422).json({
          error:
            "SMS campaigns are temporarily disabled. Create an email campaign instead.",
        });
      }

      const result = await db.campaign.updateMany({
        where: {
          id: campaignId,
          businessId,
          ownerId: req.user!.id,
          status: "DRAFT",
          channel: "EMAIL",
        },
        data: {
          title,
          message,
          channel,
          sendAt: sendAt ? new Date(sendAt) : null,
          targetAudience: targetAudience ?? "ALL",
          targetTags: targetTags ?? [],
        },
      });

      if (result.count === 0) {
        return res.status(404).json({
          error:
            "Campaign not found. Queued or sent campaigns cannot be edited.",
        });
      }

      const updatedCampaign = await db.campaign.findFirst({
        where: {
          id: campaignId,
          businessId,
          ownerId: req.user!.id,
        },
      });

      res.json(updatedCampaign);
    },
  );

  campaignRouter.post(
    "/:campaignId/queue",
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);
      const campaignId = getParam(req.params.campaignId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      if (!campaignId) {
        return res.status(400).json({ error: "Invalid campaign ID" });
      }

      if (apiEnv.nodeEnv === "production") {
        if (!req.user?.emailConfirmed) {
          return res.status(403).json({
            error: "Confirm your account email before sending campaigns.",
          });
        }

        if (
          !isCampaignSenderApproved(
            req.user!.id,
            apiEnv.campaignSenderAllowlist,
          )
        ) {
          return res.status(403).json({
            error: "Campaign sending is not enabled for this account.",
          });
        }
      }

      const business = await verifyBusinessOwnership(businessId, req.user!.id);

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const draftCampaign = await db.campaign.findFirst({
        where: {
          id: campaignId,
          businessId,
          ownerId: req.user!.id,
          status: "DRAFT",
        },
      });

      if (!draftCampaign) {
        return res.status(404).json({
          error: "Draft campaign not found or campaign is already queued/sent",
        });
      }

      if (draftCampaign.channel === "SMS") {
        return res.status(409).json({
          error: "SMS campaigns are temporarily disabled and cannot be queued.",
        });
      }

      const customers = await db.customer.findMany({
        where: {
          businessId,
          ownerId: req.user!.id,
        },
      });

      const snapshots = customers.map((customer) => {
        const eligibility = getCampaignEligibility(draftCampaign, customer);

        return {
          ownerId: req.user!.id,
          businessId,
          campaignId,
          customerId: customer.id,
          channel: draftCampaign.channel,
          targetAudience: draftCampaign.targetAudience,

          recipient: eligibility.recipient,
          eligible: eligibility.eligible,
          reason: eligibility.reason,

          emailOptInAtQueue: customer.emailOptIn,
          smsOptInAtQueue: customer.smsOptIn,
          unsubscribedAtAtQueue: customer.unsubscribedAt,
          unsubscribeTokenAtQueue: customer.unsubscribeToken,
        };
      });

      const eligibleCount = snapshots.filter(
        (snapshot) => snapshot.eligible,
      ).length;
      if (eligibleCount === 0) {
        return res.status(409).json({
          error: "This campaign has no eligible, opted-in email recipients.",
        });
      }

      if (
        eligibleCount > CAMPAIGN_EMAIL_SAFETY_LIMITS.maxRecipientsPerCampaign
      ) {
        return res.status(409).json({
          error: `Campaigns are limited to ${CAMPAIGN_EMAIL_SAFETY_LIMITS.maxRecipientsPerCampaign} recipients. Narrow the audience before sending.`,
          eligibleCount,
          maxRecipients: CAMPAIGN_EMAIL_SAFETY_LIMITS.maxRecipientsPerCampaign,
        });
      }

      const attemptId = randomUUID();
      const queued = await db.$transaction(async (tx) => {
        const result = await tx.campaign.updateMany({
          where: {
            id: campaignId,
            businessId,
            ownerId: req.user!.id,
            status: "DRAFT",
            channel: "EMAIL",
            updatedAt: draftCampaign.updatedAt,
          },
          data: {
            status: "QUEUED",
            attemptId,
            claimedAt: null,
            enqueuedAt: null,
            retryLogIds: [],
            attemptHistory: {
              push: {
                event: "queued",
                attemptId,
                at: new Date().toISOString(),
                recipientCount: eligibleCount,
              },
            },
          },
        });

        if (result.count === 0) {
          return false;
        }

        await tx.campaignRecipientSnapshot.deleteMany({
          where: {
            campaignId,
            businessId,
            ownerId: req.user!.id,
          },
        });

        await tx.campaignRecipientSnapshot.createMany({
          data: snapshots,
        });

        return true;
      });

      if (!queued) {
        return res.status(404).json({
          error: "Draft campaign not found or campaign is already queued/sent",
        });
      }

      const delay = draftCampaign.sendAt
        ? Math.max(draftCampaign.sendAt.getTime() - Date.now(), 0)
        : 0;

      try {
        await enqueueAttempt(
          db,
          queue,
          { campaignId, businessId, ownerId: req.user!.id, attemptId },
          delay,
        );
      } catch (queueError) {
        try {
          await db.$transaction(async (tx) => {
            const rollback = await tx.campaign.updateMany({
              where: {
                id: campaignId,
                businessId,
                ownerId: req.user!.id,
                status: "QUEUED",
                attemptId,
                claimedAt: null,
                enqueuedAt: null,
              },
              data: {
                status: "DRAFT",
                attemptId: null,
                attemptHistory: {
                  push: {
                    event: "enqueue_failed",
                    attemptId,
                    at: new Date().toISOString(),
                  },
                },
              },
            });
            if (!rollback.count) return;
            await tx.campaignRecipientSnapshot.deleteMany({
              where: {
                campaignId,
                businessId,
                ownerId: req.user!.id,
              },
            });
          });
        } catch (rollbackError) {
          console.error(
            "Failed to roll back campaign status after queue error",
            rollbackError,
          );
        }
        throw queueError;
      }

      res.json({
        message:
          delay > 0
            ? "Campaign scheduled successfully"
            : "Campaign queued successfully",
        campaignId,
        delay,
        scheduledFor: draftCampaign.sendAt,
      });
    },
  );

  campaignRouter.delete(
    "/:campaignId",
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);
      const campaignId = getParam(req.params.campaignId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      if (!campaignId) {
        return res.status(400).json({ error: "Invalid campaign ID" });
      }

      const business = await verifyBusinessOwnership(businessId, req.user!.id);

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const result = await db.campaign.deleteMany({
        where: {
          id: campaignId,
          businessId,
          ownerId: req.user!.id,
          status: "DRAFT",
        },
      });

      if (result.count === 0) {
        return res.status(404).json({
          error:
            "Campaign not found. Queued or sent campaigns cannot be deleted.",
        });
      }

      res.status(204).send();
    },
  );

  campaignRouter.post(
    "/:campaignId/test-send",
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);
      const campaignId = getParam(req.params.campaignId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }
      if (!campaignId) {
        return res.status(400).json({ error: "Invalid campaign ID" });
      }
      if (!req.user?.email) {
        return res.status(400).json({
          error: "Your account has no email address to receive a test email.",
        });
      }

      if (apiEnv.nodeEnv === "production") {
        if (!req.user.emailConfirmed) {
          return res.status(403).json({
            error: "Confirm your account email before sending test emails.",
          });
        }
        if (
          !isCampaignSenderApproved(req.user.id, apiEnv.campaignSenderAllowlist)
        ) {
          return res.status(403).json({
            error: "Campaign sending is not enabled for this account.",
          });
        }
      }

      const business = await verifyBusinessOwnership(businessId, req.user.id);
      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const campaign = await db.campaign.findFirst({
        where: {
          id: campaignId,
          businessId,
          ownerId: req.user.id,
        },
      });
      if (!campaign) {
        return res.status(404).json({ error: "Campaign not found" });
      }
      if (campaign.channel === "SMS") {
        return res.status(422).json({
          error: "Test emails are only available for email campaigns.",
        });
      }

      const activeQueue = queue ?? getCampaignQueue();
      await activeQueue.add(
        "send-test-campaign",
        {
          campaignId,
          businessId,
          ownerId: req.user.id,
          recipientEmail: req.user.email,
        },
        {
          attempts: 1,
          removeOnComplete: true,
          removeOnFail: true,
        },
      );

      res.json({
        message: "Test email queued",
        recipient: req.user.email,
      });
    },
  );

  campaignRouter.post(
    "/:campaignId/duplicate",
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);
      const campaignId = getParam(req.params.campaignId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }
      if (!campaignId) {
        return res.status(400).json({ error: "Invalid campaign ID" });
      }

      const business = await verifyBusinessOwnership(businessId, req.user!.id);
      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const source = await db.campaign.findFirst({
        where: {
          id: campaignId,
          businessId,
          ownerId: req.user!.id,
        },
      });
      if (!source) {
        return res.status(404).json({ error: "Campaign not found" });
      }
      if (source.channel === "SMS") {
        return res.status(422).json({
          error:
            "SMS campaigns are temporarily disabled and cannot be duplicated.",
        });
      }

      const suffix = " (Copy)";
      const baseTitle =
        source.title.length + suffix.length > 200
          ? source.title.slice(0, 200 - suffix.length)
          : source.title;

      const copy = await db.campaign.create({
        data: {
          ownerId: req.user!.id,
          businessId,
          title: `${baseTitle}${suffix}`,
          message: source.message,
          channel: "EMAIL",
          targetAudience: source.targetAudience,
          targetTags: source.targetTags ?? [],
          sendAt: null,
        },
      });

      res.status(201).json(copy);
    },
  );

  campaignRouter.post(
    "/:campaignId/cancel",
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);
      const campaignId = getParam(req.params.campaignId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }
      if (!campaignId) {
        return res.status(400).json({ error: "Invalid campaign ID" });
      }

      const business = await verifyBusinessOwnership(businessId, req.user!.id);
      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const queuedCampaign = await db.campaign.findFirst({
        where: {
          id: campaignId,
          businessId,
          ownerId: req.user!.id,
          status: "QUEUED",
        },
      });
      if (!queuedCampaign) {
        return res.status(409).json({
          error: "Only queued or scheduled campaigns can be cancelled.",
        });
      }

      const attemptId = queuedCampaign.attemptId ?? null;
      const retry = queuedCampaign.retryLogIds?.length > 0;
      const cancelled = await db.$transaction(async (tx) => {
        const result = await tx.campaign.updateMany({
          where: {
            id: campaignId,
            businessId,
            ownerId: req.user!.id,
            status: "QUEUED",
            attemptId,
            claimedAt: null,
          },
          data: {
            status: retry ? "FAILED" : "DRAFT",
            attemptId: null,
            enqueuedAt: null,
            retryLogIds: [],
            attemptHistory: {
              push: {
                event: "cancelled",
                attemptId,
                at: new Date().toISOString(),
              },
            },
          },
        });
        if (result.count === 0) return false;
        if (retry) return true;
        await tx.campaignRecipientSnapshot.deleteMany({
          where: {
            campaignId,
            businessId,
            ownerId: req.user!.id,
          },
        });
        return true;
      });

      if (!cancelled) {
        return res.status(409).json({
          error: "This campaign is no longer queued and cannot be cancelled.",
        });
      }

      // The database fence already prevents delivery even if Redis is unavailable.
      try {
        const job = await (queue ?? getCampaignQueue()).getJob?.(
          campaignJobId(campaignId, attemptId),
        );
        await job?.remove();
      } catch (error) {
        console.warn("Could not remove cancelled campaign job", error);
      }
      const updated = await db.campaign.findFirst({
        where: {
          id: campaignId,
          businessId,
          ownerId: req.user!.id,
        },
      });

      res.json(updated);
    },
  );

  campaignRouter.post(
    "/:campaignId/retry-failed",
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);
      const campaignId = getParam(req.params.campaignId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }
      if (!campaignId) {
        return res.status(400).json({ error: "Invalid campaign ID" });
      }

      if (apiEnv.nodeEnv === "production") {
        if (!req.user?.emailConfirmed) {
          return res.status(403).json({
            error: "Confirm your account email before sending campaigns.",
          });
        }
        if (
          !isCampaignSenderApproved(
            req.user!.id,
            apiEnv.campaignSenderAllowlist,
          )
        ) {
          return res.status(403).json({
            error: "Campaign sending is not enabled for this account.",
          });
        }
      }

      const business = await verifyBusinessOwnership(businessId, req.user!.id);
      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const failedCampaign = await db.campaign.findFirst({
        where: {
          id: campaignId,
          businessId,
          ownerId: req.user!.id,
          status: "FAILED",
          channel: "EMAIL",
        },
      });
      if (!failedCampaign) {
        return res.status(409).json({
          error: "Only failed email campaigns can retry failed recipients.",
        });
      }

      const [snapshots, logs] = await Promise.all([
        db.campaignRecipientSnapshot.findMany({
          where: {
            campaignId,
            businessId,
            ownerId: req.user!.id,
            eligible: true,
          },
          select: { customerId: true },
        }),
        db.messageLog.findMany({
          where: {
            campaignId,
            businessId,
            ownerId: req.user!.id,
          },
          distinct: ["customerId"],
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: {
            id: true,
            customerId: true,
            status: true,
            errorMessage: true,
          },
        }),
      ]);

      const eligibleIds = new Set(
        snapshots.map((snapshot) => snapshot.customerId),
      );
      const retryableLogIds = logs
        .filter(
          (log) =>
            log.status === "FAILED" &&
            eligibleIds.has(log.customerId) &&
            !isSkippedBeforeSendReason(log.errorMessage),
        )
        .map((log) => log.id);

      if (retryableLogIds.length === 0) {
        return res.status(409).json({
          error: "There are no failed deliveries to retry.",
        });
      }

      const attemptId = randomUUID();
      const moved = await db.$transaction(async (tx) => {
        const result = await tx.campaign.updateMany({
          where: {
            id: campaignId,
            businessId,
            ownerId: req.user!.id,
            status: "FAILED",
            channel: "EMAIL",
            updatedAt: failedCampaign.updatedAt,
          },
          data: {
            status: "QUEUED",
            attemptId,
            claimedAt: null,
            enqueuedAt: null,
            retryLogIds: retryableLogIds,
            attemptHistory: {
              push: {
                event: "retry",
                attemptId,
                at: new Date().toISOString(),
                recipientCount: retryableLogIds.length,
              },
            },
            sendAt: null,
          },
        });
        if (result.count === 0) {
          return false;
        }
        return true;
      });

      if (!moved) {
        return res.status(409).json({
          error: "Campaign could not be queued for retry.",
        });
      }

      try {
        await enqueueAttempt(
          db,
          queue,
          { campaignId, businessId, ownerId: req.user!.id, attemptId },
          0,
        );
      } catch (queueError) {
        try {
          await db.campaign.updateMany({
            where: {
              id: campaignId,
              businessId,
              ownerId: req.user!.id,
              status: "QUEUED",
              attemptId,
              claimedAt: null,
              enqueuedAt: null,
            },
            data: {
              status: "FAILED",
              attemptId: null,
              retryLogIds: [],
              attemptHistory: {
                push: {
                  event: "enqueue_failed",
                  attemptId,
                  at: new Date().toISOString(),
                },
              },
            },
          });
        } catch (rollbackError) {
          console.error(
            "Failed to roll back campaign status after retry queue error",
            rollbackError,
          );
        }
        throw queueError;
      }

      res.json({
        message: "Retrying failed recipients",
        campaignId,
        retryCount: retryableLogIds.length,
      });
    },
  );

  return campaignRouter;
}

export const campaignRouter = createCampaignRouter();
