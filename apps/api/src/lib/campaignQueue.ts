import { prisma } from "@direconnect/db";
import { Queue } from "bullmq";
import { Redis } from "ioredis";

export type SendCampaignJobData = {
  campaignId: string;
  attemptId?: string;
  businessId: string;
  ownerId: string;
};

export type SendTestCampaignJobData = SendCampaignJobData & {
  recipientEmail: string;
};

export type CampaignQueueJobData =
  | SendCampaignJobData
  | SendTestCampaignJobData;

let connection: Redis | null = null;
let queue: Queue<CampaignQueueJobData> | null = null;

/** Lazily initializes the Redis connection and BullMQ queue on first use. */
export function getCampaignQueue(): Queue<CampaignQueueJobData> {
  if (queue) {
    return queue;
  }

  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    throw new Error("Missing required environment variable: REDIS_URL");
  }

  connection = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
  });

  queue = new Queue<CampaignQueueJobData>("campaign-send", {
    connection,
  });

  return queue;
}

export async function closeCampaignQueue(): Promise<void> {
  const activeQueue = queue;
  const activeConnection = connection;
  queue = null;
  connection = null;

  if (activeQueue) {
    await activeQueue.close();
  }
  if (activeConnection) {
    await activeConnection.quit();
  }
}

export function campaignJobId(campaignId: string, attemptId?: string | null) {
  return attemptId
    ? "campaign-" + campaignId + "-" + attemptId
    : "campaign-" + campaignId;
}

export async function enqueueAttempt(
  db: typeof prisma,
  queue: Pick<ReturnType<typeof getCampaignQueue>, "add"> | undefined,
  data: SendCampaignJobData & { attemptId: string },
  delay: number,
) {
  const { campaignId, businessId, ownerId, attemptId } = data;
  await (queue ?? getCampaignQueue()).add("send-campaign", data, {
    delay,
    jobId: campaignJobId(campaignId, attemptId),
    attempts: 3,
    backoff: { type: "custom" },
    removeOnComplete: true,
    removeOnFail: false,
  });

  // If acknowledgement fails, recovery can safely publish the same BullMQ ID.
  await db.campaign
    .updateMany({
      where: {
        id: campaignId,
        businessId,
        ownerId,
        attemptId,
        status: "QUEUED",
      },
      data: { enqueuedAt: new Date() },
    })
    .catch((error) =>
      console.error("Failed to acknowledge campaign enqueue", error),
    );
}

// The QUEUED row is the durable enqueue request. Recover a crash between commit
// and Redis acceptance, leaving recent requests to their originating handlers.
export async function recoverCampaignEnqueues(
  db: typeof prisma = prisma,
  queue?: Pick<ReturnType<typeof getCampaignQueue>, "add">,
) {
  const pending = await db.campaign.findMany({
    where: {
      status: "QUEUED",
      attemptId: { not: null },
      claimedAt: null,
      enqueuedAt: null,
      updatedAt: { lt: new Date(Date.now() - 60000) },
    },
    select: {
      id: true,
      businessId: true,
      ownerId: true,
      attemptId: true,
      sendAt: true,
    },
    take: 100,
    orderBy: { updatedAt: "asc" },
  });
  for (const { id, businessId, ownerId, attemptId, sendAt } of pending) {
    if (attemptId)
      await enqueueAttempt(
        db,
        queue,
        { campaignId: id, businessId, ownerId, attemptId },
        sendAt ? Math.max(0, sendAt.getTime() - Date.now()) : 0,
      );
  }
}
