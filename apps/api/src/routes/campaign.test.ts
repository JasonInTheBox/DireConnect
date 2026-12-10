import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCampaignRouter } from "./campaign.ts";

const mocks = {
  businessFindUnique: vi.fn(),

  campaignFindMany: vi.fn(),
  campaignCount: vi.fn(),
  campaignCreate: vi.fn(),
  campaignFindFirst: vi.fn(),
  campaignUpdateMany: vi.fn(),

  customerFindMany: vi.fn(),

  campaignRecipientSnapshotFindMany: vi.fn(),
  campaignRecipientSnapshotDeleteMany: vi.fn(),
  campaignRecipientSnapshotCreateMany: vi.fn(),

  messageLogFindMany: vi.fn(),
  messageLogDeleteMany: vi.fn(),

  queueAdd: vi.fn(),
  queueGetJob: vi.fn(),
};

function createTestApp() {
  const fakeRequireAuth = async (req: any, _res: any, next: any) => {
    req.user = {
      id: "user-1",
      email: "jason@example.com",
    };

    next();
  };

  const mockDb = {
    $transaction: vi.fn(async (callback: (tx: any) => Promise<any>) => callback(mockDb)),
    business: {
      findUnique: mocks.businessFindUnique,
    },
    campaign: {
      findMany: mocks.campaignFindMany,
      count: mocks.campaignCount,
      create: mocks.campaignCreate,
      findFirst: mocks.campaignFindFirst,
      updateMany: mocks.campaignUpdateMany,
    },
    customer: {
      findMany: mocks.customerFindMany,
    },
    campaignRecipientSnapshot: {
      findMany: mocks.campaignRecipientSnapshotFindMany,
      deleteMany: mocks.campaignRecipientSnapshotDeleteMany,
      createMany: mocks.campaignRecipientSnapshotCreateMany,
    },
    messageLog: {
      findMany: mocks.messageLogFindMany,
      deleteMany: mocks.messageLogDeleteMany,
    },
  };

  const mockQueue = {
    add: mocks.queueAdd,
    getJob: mocks.queueGetJob,
  };

  const campaignRouter = createCampaignRouter(
    mockDb as any,
    fakeRequireAuth,
    mockQueue as any,
  );

  const app = express();

  app.use(express.json());

  app.use("/businesses/:businessId/campaigns", campaignRouter);

  return app;
}

describe("campaign routes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("GET /businesses/:businessId/campaigns returns campaigns for an owned business", async () => {
    mocks.businessFindUnique.mockResolvedValue({
      id: "business-1",
      ownerId: "user-1",
      name: "Jason's Test Business",
    });

    mocks.campaignFindMany.mockResolvedValue([
      {
        id: "campaign-1",
        ownerId: "user-1",
        businessId: "business-1",
        title: "Summer Promo",
        message: "Hello customers",
        channel: "EMAIL",
        targetAudience: "EMAIL_OPTED_IN",
        status: "DRAFT",
        sendAt: null,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      },
    ]);

    const response = await request(createTestApp()).get(
      "/businesses/business-1/campaigns",
    );

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].id).toBe("campaign-1");
    expect(response.body[0].businessId).toBe("business-1");

    expect(mocks.businessFindUnique).toHaveBeenCalledWith({
      where: {
        id_ownerId: {
          id: "business-1",
          ownerId: "user-1",
        },
      },
    });

    expect(mocks.campaignFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          businessId: "business-1",
          ownerId: "user-1",
        },
        orderBy: {
          createdAt: "desc",
        },
      }),
    );
  });

  it("GET /businesses/:businessId/campaigns returns 404 when business is not owned", async () => {
    mocks.businessFindUnique.mockResolvedValue(null);

    const response = await request(createTestApp()).get(
      "/businesses/business-1/campaigns",
    );

    expect(response.status).toBe(404);
    expect(response.body.error).toBe("Business not found");
    expect(mocks.campaignFindMany).not.toHaveBeenCalled();
  });

  it("POST /businesses/:businessId/campaigns creates a campaign for an owned business", async () => {
    const sendAt = "2099-01-01T00:00:00.000Z";

    mocks.businessFindUnique.mockResolvedValue({
      id: "business-1",
      ownerId: "user-1",
      name: "Jason's Test Business",
    });

    mocks.campaignCreate.mockResolvedValue({
      id: "campaign-1",
      ownerId: "user-1",
      businessId: "business-1",
      title: "Summer Promo",
      message: "Hello customers",
      channel: "EMAIL",
      targetAudience: "EMAIL_OPTED_IN",
      status: "DRAFT",
      sendAt: new Date(sendAt),
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    });

    const response = await request(createTestApp())
      .post("/businesses/business-1/campaigns")
      .send({
        title: "Summer Promo",
        message: "Hello customers",
        channel: "EMAIL",
        targetAudience: "EMAIL_OPTED_IN",
        sendAt,
      });

    expect(response.status).toBe(201);
    expect(response.body.id).toBe("campaign-1");
    expect(response.body.businessId).toBe("business-1");
    expect(response.body.ownerId).toBe("user-1");

    expect(mocks.campaignCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          ownerId: "user-1",
          businessId: "business-1",
          title: "Summer Promo",
          message: "Hello customers",
          channel: "EMAIL",
          targetAudience: "EMAIL_OPTED_IN",
          sendAt: new Date(sendAt),
        }),
      }),
    );
  });

  it("POST /businesses/:businessId/campaigns rejects invalid campaign data", async () => {
    const response = await request(createTestApp())
      .post("/businesses/business-1/campaigns")
      .send({
        title: "",
        message: "",
        channel: "EMAIL",
        targetAudience: "EMAIL_OPTED_IN",
        sendAt: "2099-01-01T00:00:00.000Z",
      });

    expect(response.status).toBe(400);
    expect(mocks.campaignCreate).not.toHaveBeenCalled();
  });

  it("POST /businesses/:businessId/campaigns rejects SMS campaigns", async () => {
    mocks.businessFindUnique.mockResolvedValue({
      id: "business-1",
      ownerId: "user-1",
      name: "Jason's Test Business",
    });

    const response = await request(createTestApp())
      .post("/businesses/business-1/campaigns")
      .send({
        title: "SMS Promo",
        message: "Hello customers",
        channel: "SMS",
        targetAudience: "SMS_OPTED_IN",
      });

    expect(response.status).toBe(422);
    expect(response.body.error).toMatch(/SMS campaigns are temporarily disabled/);
    expect(mocks.campaignCreate).not.toHaveBeenCalled();
  });

  it("GET /businesses/:businessId/campaigns/:campaignId/preview returns audience preview", async () => {
    mocks.businessFindUnique.mockResolvedValue({
      id: "business-1",
      ownerId: "user-1",
      name: "Jason's Test Business",
    });

    mocks.campaignFindFirst.mockResolvedValue({
      id: "campaign-1",
      ownerId: "user-1",
      businessId: "business-1",
      title: "Summer Promo",
      message: "Hello customers",
      channel: "EMAIL",
      targetAudience: "EMAIL_OPTED_IN",
      status: "DRAFT",
      sendAt: null,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    });

    mocks.campaignRecipientSnapshotFindMany.mockResolvedValue([]);

    mocks.customerFindMany.mockResolvedValue([
      {
        id: "customer-1",
        ownerId: "user-1",
        businessId: "business-1",
        firstName: "Alice",
        lastName: "Chen",
        email: "alice@example.com",
        phone: "1234567890",
        emailOptIn: true,
        smsOptIn: false,
        unsubscribedAt: null,
        unsubscribeToken: "token-1",
      },
      {
        id: "customer-2",
        ownerId: "user-1",
        businessId: "business-1",
        firstName: "Bob",
        lastName: "Lee",
        email: "bob@example.com",
        phone: "1234567890",
        emailOptIn: false,
        smsOptIn: false,
        unsubscribedAt: null,
        unsubscribeToken: "token-2",
      },
    ]);

    const response = await request(createTestApp()).get(
      "/businesses/business-1/campaigns/campaign-1/preview",
    );

    expect(response.status).toBe(200);
    expect(response.body.campaign.id).toBe("campaign-1");
    expect(response.body.summary.totalCustomers).toBe(2);
    expect(response.body.summary.eligibleCount).toBe(1);
    expect(response.body.summary.skippedCount).toBe(1);
    expect(response.body.summary.isSnapshot).toBe(false);
  });

  it("POST /businesses/:businessId/campaigns/:campaignId/queue queues a draft campaign", async () => {
    mocks.businessFindUnique.mockResolvedValue({
      id: "business-1",
      ownerId: "user-1",
      name: "Jason's Test Business",
    });

    mocks.campaignUpdateMany.mockResolvedValue({
      count: 1,
    });

    mocks.campaignFindFirst.mockResolvedValue({
      id: "campaign-1",
      ownerId: "user-1",
      businessId: "business-1",
      title: "Summer Promo",
      message: "Hello customers",
      channel: "EMAIL",
      targetAudience: "EMAIL_OPTED_IN",
      status: "QUEUED",
      sendAt: null,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    });

    mocks.customerFindMany.mockResolvedValue([
      {
        id: "customer-1",
        ownerId: "user-1",
        businessId: "business-1",
        firstName: "Alice",
        lastName: "Chen",
        email: "alice@example.com",
        phone: "1234567890",
        emailOptIn: true,
        smsOptIn: false,
        unsubscribedAt: null,
        unsubscribeToken: "token-1",
      },
    ]);

    mocks.campaignRecipientSnapshotDeleteMany.mockResolvedValue({
      count: 0,
    });

    mocks.campaignRecipientSnapshotCreateMany.mockResolvedValue({
      count: 1,
    });

    mocks.queueAdd.mockResolvedValue({
      id: "job-1",
    });

    const response = await request(createTestApp()).post(
      "/businesses/business-1/campaigns/campaign-1/queue",
    );

    expect(response.status).toBe(200);
    expect(response.body.message).toBe("Campaign queued successfully");
    expect(response.body.campaignId).toBe("campaign-1");

    expect(mocks.campaignUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "campaign-1",
          businessId: "business-1",
          ownerId: "user-1",
          status: "DRAFT",
          channel: "EMAIL",
        },
        data: {
          status: "QUEUED",
        },
      }),
    );

    expect(mocks.campaignRecipientSnapshotDeleteMany).toHaveBeenCalled();
    expect(mocks.campaignRecipientSnapshotCreateMany).toHaveBeenCalled();

    expect(mocks.queueAdd).toHaveBeenCalledWith(
      "send-campaign",
      {
        campaignId: "campaign-1",
        businessId: "business-1",
        ownerId: "user-1",
      },
      expect.objectContaining({
        delay: 0,
        attempts: 3,
        removeOnComplete: true,
        removeOnFail: false,
      }),
    );
  });

  it("does not queue an existing SMS draft", async () => {
    mocks.businessFindUnique.mockResolvedValue({
      id: "business-1",
      ownerId: "user-1",
      name: "Jason's Test Business",
    });
    mocks.campaignFindFirst.mockResolvedValue({
      id: "campaign-sms",
      businessId: "business-1",
      ownerId: "user-1",
      channel: "SMS",
      status: "DRAFT",
    });

    const response = await request(createTestApp()).post(
      "/businesses/business-1/campaigns/campaign-sms/queue",
    );

    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/SMS campaigns are temporarily disabled/);
    expect(mocks.campaignUpdateMany).not.toHaveBeenCalled();
    expect(mocks.queueAdd).not.toHaveBeenCalled();
  });

  it("rolls back campaign to DRAFT if enqueueing in Redis fails", async () => {
    mocks.businessFindUnique.mockResolvedValue({
      id: "business-1",
      ownerId: "user-1",
      name: "Jason's Test Business",
    });
    mocks.campaignFindFirst.mockResolvedValue({
      id: "campaign-1",
      ownerId: "user-1",
      businessId: "business-1",
      title: "Summer Promo",
      message: "Hello customers",
      channel: "EMAIL",
      targetAudience: "EMAIL_OPTED_IN",
      status: "DRAFT",
      sendAt: null,
    });
    mocks.customerFindMany.mockResolvedValue([
      {
        id: "customer-1",
        ownerId: "user-1",
        businessId: "business-1",
        firstName: "Alice",
        email: "alice@example.com",
        phone: null,
        emailOptIn: true,
        smsOptIn: false,
        unsubscribedAt: null,
        unsubscribeToken: "token-1",
      },
    ]);
    mocks.campaignUpdateMany.mockResolvedValue({ count: 1 });
    mocks.campaignRecipientSnapshotDeleteMany.mockResolvedValue({ count: 0 });
    mocks.campaignRecipientSnapshotCreateMany.mockResolvedValue({ count: 1 });
    mocks.queueAdd.mockRejectedValue(new Error("Redis unavailable"));

    const response = await request(createTestApp()).post(
      "/businesses/business-1/campaigns/campaign-1/queue",
    );

    expect(response.status).toBe(500);
    expect(mocks.campaignUpdateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: expect.objectContaining({ id: "campaign-1", status: "QUEUED" }),
        data: { status: "DRAFT" },
      }),
    );
    expect(mocks.campaignRecipientSnapshotDeleteMany).toHaveBeenCalledTimes(2);
  });

  it("GET /businesses/:businessId/campaigns/:campaignId returns a single campaign", async () => {
    mocks.businessFindUnique.mockResolvedValue({ id: "business-1", ownerId: "user-1" });
    mocks.campaignFindFirst.mockResolvedValue({
      id: "campaign-1",
      ownerId: "user-1",
      businessId: "business-1",
      title: "Summer Promo",
      status: "DRAFT",
    });

    const response = await request(createTestApp()).get(
      "/businesses/business-1/campaigns/campaign-1",
    );

    expect(response.status).toBe(200);
    expect(response.body.id).toBe("campaign-1");
  });

  it("GET /businesses/:businessId/campaigns supports optional limit/offset pagination with X-Total-Count", async () => {
    mocks.businessFindUnique.mockResolvedValue({ id: "business-1", ownerId: "user-1" });
    mocks.campaignFindMany.mockResolvedValue([{ id: "campaign-2" }]);
    mocks.campaignCount.mockResolvedValue(5);

    const response = await request(createTestApp()).get(
      "/businesses/business-1/campaigns?limit=1&offset=2",
    );

    expect(response.status).toBe(200);
    expect(response.headers["x-total-count"]).toBe("5");
    expect(mocks.campaignFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 2, take: 1 }),
    );
  });

  it("POST /:campaignId/test-send queues a test email to the logged-in user", async () => {
    mocks.businessFindUnique.mockResolvedValue({ id: "business-1", ownerId: "user-1" });
    mocks.campaignFindFirst.mockResolvedValue({
      id: "campaign-1",
      businessId: "business-1",
      ownerId: "user-1",
      channel: "EMAIL",
      status: "DRAFT",
    });
    mocks.queueAdd.mockResolvedValue({ id: "test-job-1" });

    const response = await request(createTestApp()).post(
      "/businesses/business-1/campaigns/campaign-1/test-send",
    );

    expect(response.status).toBe(200);
    expect(response.body.recipient).toBe("jason@example.com");
    expect(mocks.queueAdd).toHaveBeenCalledWith(
      "send-test-campaign",
      expect.objectContaining({
        campaignId: "campaign-1",
        recipientEmail: "jason@example.com",
      }),
      expect.any(Object),
    );
  });

  it("POST /:campaignId/duplicate creates a DRAFT copy of an email campaign", async () => {
    mocks.businessFindUnique.mockResolvedValue({ id: "business-1", ownerId: "user-1" });
    mocks.campaignFindFirst.mockResolvedValue({
      id: "campaign-1",
      businessId: "business-1",
      ownerId: "user-1",
      title: "Spring Menu",
      message: "Fresh pastries",
      channel: "EMAIL",
      targetAudience: "EMAIL_OPTED_IN",
      status: "SENT",
    });
    mocks.campaignCreate.mockResolvedValue({ id: "campaign-copy", title: "Spring Menu (Copy)" });

    const response = await request(createTestApp()).post(
      "/businesses/business-1/campaigns/campaign-1/duplicate",
    );

    expect(response.status).toBe(201);
    expect(mocks.campaignCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: "Spring Menu (Copy)",
          message: "Fresh pastries",
          sendAt: null,
        }),
      }),
    );
  });

  it("POST /:campaignId/cancel removes delayed job and moves QUEUED campaign back to DRAFT", async () => {
    const removeJob = vi.fn().mockResolvedValue(undefined);
    mocks.businessFindUnique.mockResolvedValue({ id: "business-1", ownerId: "user-1" });
    mocks.campaignFindFirst
      .mockResolvedValueOnce({ id: "campaign-1", status: "QUEUED", channel: "EMAIL" })
      .mockResolvedValueOnce({ id: "campaign-1", status: "DRAFT", channel: "EMAIL" });
    mocks.queueGetJob.mockResolvedValue({
      getState: vi.fn().mockResolvedValue("delayed"),
      remove: removeJob,
    });
    mocks.campaignUpdateMany.mockResolvedValue({ count: 1 });
    mocks.campaignRecipientSnapshotDeleteMany.mockResolvedValue({ count: 2 });

    const response = await request(createTestApp()).post(
      "/businesses/business-1/campaigns/campaign-1/cancel",
    );

    expect(response.status).toBe(200);
    expect(removeJob).toHaveBeenCalled();
    expect(response.body.status).toBe("DRAFT");
  });

  it("POST /:campaignId/retry-failed clears failed logs and re-queues only failed recipients", async () => {
    mocks.businessFindUnique.mockResolvedValue({ id: "business-1", ownerId: "user-1" });
    mocks.campaignFindFirst.mockResolvedValue({
      id: "campaign-1",
      status: "FAILED",
      channel: "EMAIL",
    });
    mocks.campaignRecipientSnapshotFindMany.mockResolvedValue([{ customerId: "c-1" }]);
    mocks.messageLogFindMany.mockResolvedValue([{ id: "log-1", customerId: "c-1" }]);
    mocks.campaignUpdateMany.mockResolvedValue({ count: 1 });
    mocks.messageLogDeleteMany.mockResolvedValue({ count: 1 });
    mocks.queueAdd.mockResolvedValue({ id: "retry-job-1" });

    const response = await request(createTestApp()).post(
      "/businesses/business-1/campaigns/campaign-1/retry-failed",
    );

    expect(response.status).toBe(200);
    expect(response.body.retryCount).toBe(1);
    expect(mocks.messageLogDeleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { in: ["log-1"] } }),
      }),
    );
    expect(mocks.queueAdd).toHaveBeenCalledWith(
      "send-campaign",
      expect.objectContaining({ campaignId: "campaign-1" }),
      expect.any(Object),
    );
  });
});
