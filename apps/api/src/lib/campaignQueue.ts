import { Queue } from "bullmq";
import { Redis } from "ioredis";

export type SendCampaignJobData = {
  campaignId: string;
  businessId: string;
  ownerId: string;
};

export type SendTestCampaignJobData = SendCampaignJobData & {
  recipientEmail: string;
};

export type CampaignQueueJobData = SendCampaignJobData | SendTestCampaignJobData;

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
    maxRetriesPerRequest: null,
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
