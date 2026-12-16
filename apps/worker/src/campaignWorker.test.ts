import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  processCampaignJob,
  processTestCampaignJob,
} from "./campaignWorker.ts";

const mocks = {
  campaignFindFirst: vi.fn(),
  reserveEmail: vi.fn(),
  campaignUpdateMany: vi.fn(),
  customerFindFirst: vi.fn(),
  messageLogFindMany: vi.fn(),
  messageLogCreate: vi.fn(),
  messageLogUpdate: vi.fn(),
  sendMessage: vi.fn(),
  emailHtmlBuilder: vi.fn(),
};

function createMockDb() {
  return {
    campaign: {
      findFirst: mocks.campaignFindFirst,
      updateMany: mocks.campaignUpdateMany,
    },
    customer: {
      findFirst: mocks.customerFindFirst,
    },
    messageLog: {
      findMany: mocks.messageLogFindMany,
      create: mocks.messageLogCreate,
      update: mocks.messageLogUpdate,
    },
  };
}

const currentCustomer = {
  id: "customer-1",
  email: "alice@example.com",
  emailOptIn: true,
  unsubscribedAt: null,
  unsubscribeToken: "token-1",
};

const baseJobData = {
  campaignId: "campaign-1",
  businessId: "business-1",
  ownerId: "user-1",
};

const baseCampaign = {
  id: "campaign-1",
  ownerId: "user-1",
  businessId: "business-1",
  title: "Summer Promo",
  message: "Hello customers",
  channel: "EMAIL",
  targetAudience: "EMAIL_OPTED_IN",
  status: "QUEUED",
  sendAt: null,
  business: {
    id: "business-1",
    name: "Jason's Test Business",
    website: "https://example.com",
  },
  recipientSnapshots: [],
};

describe("processCampaignJob", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    mocks.emailHtmlBuilder.mockReturnValue("<p>Hello customers</p>");
    mocks.messageLogFindMany.mockResolvedValue([]);
    mocks.customerFindFirst.mockResolvedValue(currentCustomer);
    mocks.reserveEmail.mockResolvedValue({
      status: "reserved",
      log: { id: "pending" },
    });
    mocks.campaignUpdateMany.mockResolvedValue({ count: 1 });
  });

  const snapshot = {
    customerId: currentCustomer.id,
    recipient: currentCustomer.email,
    eligible: true,
  };
  const deps = {
    db: createMockDb() as any,
    reserveEmail: mocks.reserveEmail,
    messageSender: mocks.sendMessage,
  };
  it.each(["blocked", "already-sent"])(
    "honors a %s quota result",
    async (status) => {
      mocks.campaignFindFirst.mockResolvedValue({
        ...baseCampaign,
        recipientSnapshots: [snapshot],
      });
      mocks.reserveEmail.mockResolvedValue({
        status,
        log: { id: "quota-log" },
        reason: "limit",
      });
      expect(await processCampaignJob(baseJobData, deps)).toMatchObject({
        sentCount: status === "blocked" ? 0 : 1,
        failedCount: status === "blocked" ? 1 : 0,
      });
      expect(mocks.sendMessage).not.toHaveBeenCalled();
      expect(mocks.messageLogUpdate).not.toHaveBeenCalled();
    },
  );
  it("declines delivery if consent changes while reserving quota", async () => {
    mocks.campaignFindFirst.mockResolvedValue({
      ...baseCampaign,
      recipientSnapshots: [snapshot],
    });
    mocks.customerFindFirst
      .mockResolvedValueOnce(currentCustomer)
      .mockResolvedValueOnce(null);
    await processCampaignJob(baseJobData, deps);
    expect(mocks.sendMessage).not.toHaveBeenCalled();
    expect(mocks.messageLogUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "pending" },
        data: expect.objectContaining({ status: "FAILED" }),
      }),
    );
  });
  it("resumes a crashed job with the same attempt and skips completed recipients", async () => {
    const claimedAt = new Date();
    mocks.campaignFindFirst.mockResolvedValue({
      ...baseCampaign,
      claimedAt,
      recipientSnapshots: [snapshot],
    });
    mocks.messageLogFindMany.mockResolvedValue([
      { id: "sent", customerId: snapshot.customerId, status: "SENT" },
    ]);
    await processCampaignJob(
      { ...baseJobData, attemptId: "same" },
      { ...deps, resume: true },
    );
    expect(mocks.campaignUpdateMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({ claimedAt, attemptId: "same" }),
      }),
    );
    expect(mocks.reserveEmail).not.toHaveBeenCalled();
    expect(mocks.sendMessage).not.toHaveBeenCalled();
  });
  it("does not deliver if cancellation won the attempt claim", async () => {
    mocks.campaignFindFirst.mockResolvedValue({
      ...baseCampaign,
      recipientSnapshots: [snapshot],
    });
    mocks.campaignUpdateMany.mockResolvedValue({ count: 0 });
    await processCampaignJob({ ...baseJobData, attemptId: "retry" }, deps);
    expect(mocks.campaignUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ attemptId: "retry", claimedAt: null }),
      }),
    );
    expect(mocks.reserveEmail).not.toHaveBeenCalled();
    expect(mocks.sendMessage).not.toHaveBeenCalled();
  });
  it.each([
    { emailOptIn: false },
    { email: "changed@example.com" },
    { tags: [] },
  ])("rechecks the next recipient after a paused send %j", async (change) => {
    const next = {
      ...currentCustomer,
      id: "c2",
      email: "second@example.com",
      tags: ["vip"],
    };
    mocks.campaignFindFirst.mockResolvedValue({
      ...baseCampaign,
      targetTags: ["vip"],
      retryLogIds: ["old"],
      recipientSnapshots: [
        snapshot,
        { ...snapshot, customerId: next.id, recipient: next.email },
      ],
    });
    mocks.messageLogFindMany.mockResolvedValue([
      { id: "old", status: "FAILED", customerId: snapshot.customerId },
    ]);
    mocks.customerFindFirst.mockImplementation(async ({ where }) =>
      where.id === next.id
        ? { ...next }
        : { ...currentCustomer, tags: ["vip"] },
    );
    let release!: () => void;
    const paused = new Promise<void>((resolve) => {
      release = resolve;
    });
    mocks.sendMessage.mockImplementation(async () => {
      await paused;
      return { success: true };
    });
    const job = processCampaignJob(
      { ...baseJobData, attemptId: "retry" },
      deps,
    );
    await vi.waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledOnce());
    Object.assign(next, change);
    release();
    expect(await job).toMatchObject({ sentCount: 1, skippedCount: 1 });
    expect(mocks.reserveEmail).toHaveBeenCalledOnce();
    expect(mocks.sendMessage).toHaveBeenCalledOnce();
    expect(mocks.messageLogUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "pending" } }),
    );
  });

  it("sends a message to an eligible email recipient and creates a SENT log", async () => {
    mocks.campaignFindFirst.mockResolvedValue({
      ...baseCampaign,
      recipientSnapshots: [
        {
          customerId: "customer-1",
          recipient: "alice@example.com",
          eligible: true,
          reason: null,
          unsubscribeTokenAtQueue: "token-1",
        },
      ],
    });

    mocks.sendMessage.mockResolvedValue({
      success: true,
      providerMessageId: "provider-1",
    });

    const result = await processCampaignJob(baseJobData, {
      db: createMockDb() as any,
      reserveEmail: mocks.reserveEmail,
      messageSender: mocks.sendMessage,
      emailHtmlBuilder: mocks.emailHtmlBuilder,
      appUrl: "http://localhost:4000",
      now: () => new Date("2026-01-01T00:00:00.000Z"),
    });

    expect(result.processed).toBe(true);
    expect(result.sentCount).toBe(1);
    expect(result.failedCount).toBe(0);
    expect(result.skippedCount).toBe(0);

    expect(mocks.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: "EMAIL",
        recipient: "alice@example.com",
        subject: "Summer Promo",
        message:
          "Hello customers\n\nUnsubscribe: http://localhost:4000/api/unsubscribe/token-1",
        htmlMessage: "<p>Hello customers</p>",
        idempotencyKey:
          "campaign-campaign-1-customer-customer-1-recipient-alice@example.com",
      }),
    );

    expect(mocks.messageLogUpdate).toHaveBeenCalledWith({
      where: { id: "pending" },
      data: expect.objectContaining({
        providerMessageId: "provider-1",
        recipient: "alice@example.com",
        status: "SENT",
        errorMessage: null,
        sentAt: new Date("2026-01-01T00:00:00.000Z"),
      }),
    });

    expect(mocks.campaignUpdateMany).toHaveBeenCalledWith({
      where: {
        id: "campaign-1",
        businessId: "business-1",
        ownerId: "user-1",
        status: "QUEUED",
        attemptId: null,
        claimedAt: expect.any(Date),
      },
      data: expect.objectContaining({ status: "SENT" }),
    });
  });

  it("does not send to an ineligible snapshot and creates a FAILED log", async () => {
    mocks.campaignFindFirst.mockResolvedValue({
      ...baseCampaign,
      recipientSnapshots: [
        {
          customerId: "customer-1",
          recipient: "alice@example.com",
          eligible: false,
          reason: "Customer has not opted in to EMAIL",
          unsubscribeTokenAtQueue: "token-1",
        },
      ],
    });

    const result = await processCampaignJob(baseJobData, {
      db: createMockDb() as any,
      reserveEmail: mocks.reserveEmail,
      messageSender: mocks.sendMessage,
      emailHtmlBuilder: mocks.emailHtmlBuilder,
      appUrl: "http://localhost:4000",
    });

    expect(result.processed).toBe(true);
    expect(result.sentCount).toBe(0);
    expect(result.failedCount).toBe(0);
    expect(result.skippedCount).toBe(1);

    expect(mocks.sendMessage).not.toHaveBeenCalled();

    expect(mocks.messageLogCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        customerId: "customer-1",
        recipient: "alice@example.com",
        status: "FAILED",
        errorMessage: "Customer has not opted in to EMAIL",
        sentAt: null,
      }),
    });

    expect(mocks.campaignUpdateMany).toHaveBeenCalled();
  });

  it("creates a FAILED log when the message sender fails", async () => {
    mocks.campaignFindFirst.mockResolvedValue({
      ...baseCampaign,
      recipientSnapshots: [
        {
          customerId: "customer-1",
          recipient: "alice@example.com",
          eligible: true,
          reason: null,
          unsubscribeTokenAtQueue: "token-1",
        },
      ],
    });

    mocks.sendMessage.mockResolvedValue({
      success: false,
      errorMessage: "Resend send failed",
    });

    const result = await processCampaignJob(baseJobData, {
      db: createMockDb() as any,
      reserveEmail: mocks.reserveEmail,
      messageSender: mocks.sendMessage,
      emailHtmlBuilder: mocks.emailHtmlBuilder,
      appUrl: "http://localhost:4000",
    });

    expect(result.processed).toBe(true);
    expect(result.sentCount).toBe(0);
    expect(result.failedCount).toBe(1);
    expect(result.skippedCount).toBe(0);

    expect(mocks.messageLogUpdate).toHaveBeenCalledWith({
      where: { id: "pending" },
      data: expect.objectContaining({
        recipient: "alice@example.com",
        status: "FAILED",
        errorMessage: "Resend send failed",
        sentAt: null,
      }),
    });

    expect(mocks.campaignUpdateMany).toHaveBeenCalled();
  });

  it("retries temporary provider failures without marking the campaign complete", async () => {
    mocks.campaignFindFirst.mockResolvedValue({
      ...baseCampaign,
      recipientSnapshots: [
        {
          customerId: "customer-1",
          recipient: "alice@example.com",
          eligible: true,
          reason: null,
          unsubscribeTokenAtQueue: "token-1",
        },
      ],
    });
    mocks.sendMessage.mockResolvedValue({
      success: false,
      errorMessage: "Resend rate limit reached",
      retryable: true,
      retryAfterMs: 1000,
    });

    await expect(
      processCampaignJob(baseJobData, {
        db: createMockDb() as any,
        reserveEmail: mocks.reserveEmail,
        messageSender: mocks.sendMessage,
        emailHtmlBuilder: mocks.emailHtmlBuilder,
        appUrl: "http://localhost:4000",
      }),
    ).rejects.toThrow("Resend rate limit reached");

    expect(mocks.messageLogUpdate).toHaveBeenCalledWith({
      where: { id: "pending" },
      data: expect.objectContaining({
        status: "PENDING",
        errorMessage: "Resend rate limit reached",
      }),
    });
    expect(mocks.campaignUpdateMany).toHaveBeenCalledTimes(1);
  });

  it("does not send when email consent was withdrawn after queueing", async () => {
    mocks.campaignFindFirst.mockResolvedValue({
      ...baseCampaign,
      recipientSnapshots: [
        {
          customerId: "customer-1",
          recipient: "alice@example.com",
          eligible: true,
          reason: null,
          unsubscribeTokenAtQueue: "token-1",
        },
      ],
    });
    mocks.customerFindFirst.mockResolvedValue({
      ...currentCustomer,
      emailOptIn: false,
    });

    const result = await processCampaignJob(baseJobData, {
      db: createMockDb() as any,
      reserveEmail: mocks.reserveEmail,
      messageSender: mocks.sendMessage,
      emailHtmlBuilder: mocks.emailHtmlBuilder,
    });

    expect(result).toMatchObject({ processed: true, skippedCount: 1 });
    expect(mocks.sendMessage).not.toHaveBeenCalled();
    expect(mocks.messageLogCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        status: "FAILED",
        errorMessage: "Customer has not opted in to EMAIL",
      }),
    });
  });

  it("fails queued SMS campaigns without invoking any message provider", async () => {
    mocks.campaignFindFirst.mockResolvedValue({
      ...baseCampaign,
      channel: "SMS",
      recipientSnapshots: [
        {
          customerId: "customer-1",
          recipient: "5551234567",
          eligible: true,
          reason: null,
        },
      ],
    });

    const result = await processCampaignJob(baseJobData, {
      db: createMockDb() as any,
      reserveEmail: mocks.reserveEmail,
      messageSender: mocks.sendMessage,
    });

    expect(result).toMatchObject({ processed: true, failedCount: 1 });
    expect(mocks.sendMessage).not.toHaveBeenCalled();
    expect(mocks.messageLogCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        channel: "SMS",
        status: "FAILED",
        errorMessage: "SMS campaigns are temporarily disabled.",
      }),
    });
    expect(mocks.campaignUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "FAILED" }),
      }),
    );
  });

  it("skips processing when campaign is not found or not queued", async () => {
    mocks.campaignFindFirst.mockResolvedValue(null);

    const result = await processCampaignJob(baseJobData, {
      db: createMockDb() as any,
      reserveEmail: mocks.reserveEmail,
      messageSender: mocks.sendMessage,
      emailHtmlBuilder: mocks.emailHtmlBuilder,
      appUrl: "http://localhost:4000",
    });

    expect(result).toEqual({
      processed: false,
      reason: "Campaign not found or not QUEUED",
    });

    expect(mocks.sendMessage).not.toHaveBeenCalled();
    expect(mocks.messageLogCreate).not.toHaveBeenCalled();
    expect(mocks.campaignUpdateMany).not.toHaveBeenCalled();
  });

  it("strips trailing slashes from appUrl when building unsubscribe links", async () => {
    mocks.campaignFindFirst.mockResolvedValue({
      ...baseCampaign,
      recipientSnapshots: [
        {
          customerId: "customer-1",
          recipient: "alice@example.com",
          eligible: true,
          reason: null,
          unsubscribeTokenAtQueue: "token-1",
        },
      ],
    });
    mocks.sendMessage.mockResolvedValue({ success: true });

    await processCampaignJob(baseJobData, {
      db: createMockDb() as any,
      reserveEmail: mocks.reserveEmail,
      messageSender: mocks.sendMessage,
      emailHtmlBuilder: mocks.emailHtmlBuilder,
      appUrl: "https://api.example.com///",
    });

    expect(mocks.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        unsubscribeLink: "https://api.example.com/api/unsubscribe/token-1",
      }),
    );
  });

  it("records FAILED message logs when a campaign is blocked by safety limits", async () => {
    const snapshots = Array.from({ length: 11 }, (_, index) => ({
      customerId: `customer-${index + 1}`,
      recipient: `user${index + 1}@example.com`,
      eligible: true,
      reason: null,
      unsubscribeTokenAtQueue: `token-${index + 1}`,
    }));

    mocks.campaignFindFirst.mockResolvedValue({
      ...baseCampaign,
      recipientSnapshots: snapshots,
    });

    const result = await processCampaignJob(baseJobData, {
      db: createMockDb() as any,
      reserveEmail: mocks.reserveEmail,
      messageSender: mocks.sendMessage,
      emailHtmlBuilder: mocks.emailHtmlBuilder,
    });

    expect(result).toMatchObject({
      processed: true,
      sentCount: 0,
      failedCount: 11,
    });
    expect(mocks.sendMessage).not.toHaveBeenCalled();
    expect(mocks.messageLogCreate).toHaveBeenCalledTimes(11);
    expect(mocks.messageLogCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        status: "FAILED",
        errorMessage: expect.stringMatching(/10-recipient safety limit/),
      }),
    });
    expect(mocks.campaignUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "FAILED" }),
      }),
    );
  });

  it("processTestCampaignJob sends a [Test] preview email without writing message logs", async () => {
    mocks.campaignFindFirst.mockResolvedValue(baseCampaign);
    mocks.sendMessage.mockResolvedValue({ success: true });

    const result = await processTestCampaignJob(
      { ...baseJobData, recipientEmail: "owner@example.com" },
      {
        db: createMockDb() as any,
        reserveEmail: mocks.reserveEmail,
        messageSender: mocks.sendMessage,
        emailHtmlBuilder: mocks.emailHtmlBuilder,
      },
    );

    expect(result).toEqual({ sent: true });
    expect(mocks.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: "EMAIL",
        recipient: "owner@example.com",
        subject: "[Test] Summer Promo",
        message: "Hello customers",
      }),
    );
    expect(mocks.messageLogCreate).not.toHaveBeenCalled();
  });

  it("personalizes {{firstName}} and {{businessName}} tokens and sets replyTo from business email", async () => {
    mocks.campaignFindFirst.mockResolvedValue({
      ...baseCampaign,
      title: "Hi {{firstName}}, weekend special!",
      message: "Hello {{firstName}}, visit {{businessName}} soon.",
      business: {
        ...baseCampaign.business,
        email: "bakery@example.com",
      },
      recipientSnapshots: [
        {
          customerId: "customer-1",
          recipient: "alice@example.com",
          eligible: true,
          reason: null,
          unsubscribeTokenAtQueue: "token-1",
        },
      ],
    });
    mocks.customerFindFirst.mockResolvedValue({
      ...currentCustomer,
      firstName: "Alice",
    });
    mocks.sendMessage.mockResolvedValue({ success: true });

    await processCampaignJob(baseJobData, {
      db: createMockDb() as any,
      reserveEmail: mocks.reserveEmail,
      messageSender: mocks.sendMessage,
      emailHtmlBuilder: mocks.emailHtmlBuilder,
      appUrl: "http://localhost:4000",
    });

    expect(mocks.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "Hi Alice, weekend special!",
        message: expect.stringContaining(
          "Hello Alice, visit Jason's Test Business soon.",
        ),
        replyTo: "bakery@example.com",
      }),
    );
  });
});
