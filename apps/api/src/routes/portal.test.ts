import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPortalRouter } from "./portal.ts";

const authState = vi.hoisted(() => ({
  user: {
    id: "cust-user-1",
    email: "alice@example.com",
    emailConfirmed: true,
  } as { id: string; email?: string; emailConfirmed: boolean } | undefined,
}));

vi.mock("../middleware/requireAuth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = authState.user;
    next();
  },
}));

const mocks = {
  customerUpdateMany: vi.fn(),
  customerFindMany: vi.fn(),
  customerFindFirst: vi.fn(),
  customerUpdate: vi.fn(),
  customerCreate: vi.fn(),
  businessFindUnique: vi.fn(),
  pointTransactionGroupBy: vi.fn(),
  pointTransactionAggregate: vi.fn(),
  pointTransactionFindMany: vi.fn(),
  pointTransactionCreate: vi.fn(),
  rewardFindMany: vi.fn(),
  rewardFindFirst: vi.fn(),
  redemptionFindMany: vi.fn(),
  redemptionAggregate: vi.fn(),
  redemptionCount: vi.fn(),
  redemptionCreate: vi.fn(),
  redemptionUpdateMany: vi.fn(),
  executeRaw: vi.fn(),
  notificationCreate: vi.fn(),
};

function createTestApp() {
  const txMock = {
    $executeRaw: mocks.executeRaw,
    pointTransaction: {
      aggregate: mocks.pointTransactionAggregate,
    },
    rewardRedemption: {
      aggregate: mocks.redemptionAggregate,
      count: mocks.redemptionCount,
      create: mocks.redemptionCreate,
    },
    businessNotification: {
      create: mocks.notificationCreate,
    },
  };
  const app = express();
  app.use(express.json());
  app.use(
    "/api/portal",
    createPortalRouter({
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
      customer: {
        updateMany: mocks.customerUpdateMany,
        findMany: mocks.customerFindMany,
        findFirst: mocks.customerFindFirst,
        update: mocks.customerUpdate,
        create: mocks.customerCreate,
      },
      business: {
        findUnique: mocks.businessFindUnique,
      },
      pointTransaction: {
        groupBy: mocks.pointTransactionGroupBy,
        aggregate: mocks.pointTransactionAggregate,
        findMany: mocks.pointTransactionFindMany,
        create: mocks.pointTransactionCreate,
      },
      reward: {
        findMany: mocks.rewardFindMany,
        findFirst: mocks.rewardFindFirst,
      },
      rewardRedemption: {
        findMany: mocks.redemptionFindMany,
        updateMany: mocks.redemptionUpdateMany,
      },
      businessNotification: {
        create: mocks.notificationCreate,
      },
    } as any),
  );
  return app;
}

describe("customer portal routes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    authState.user = {
      id: "cust-user-1",
      email: "alice@example.com",
      emailConfirmed: true,
    };
  });

  it("rejects users whose email is not verified", async () => {
    authState.user = {
      id: "cust-user-1",
      email: "alice@example.com",
      emailConfirmed: false,
    };

    const res = await request(createTestApp()).get("/api/portal/enrollments");

    expect(res.status).toBe(403);
    expect(mocks.customerUpdateMany).not.toHaveBeenCalled();
  });

  it("GET /enrollments links verified email rows and returns safe enrollment summaries with balances", async () => {
    mocks.customerUpdateMany.mockResolvedValue({ count: 1 });
    mocks.customerFindMany.mockResolvedValue([
      {
        id: "c1",
        businessId: "b1",
        firstName: "Alice",
        lastName: "Chen",
        email: "alice@example.com",
        emailOptIn: true,
        unsubscribedAt: null,
        createdAt: new Date("2026-05-01T10:00:00.000Z"),
        business: {
          id: "b1",
          name: "Corner Bakery",
          description: "Fresh bread daily",
          website: "https://bakery.example.com",
          _count: { rewards: 2 },
        },
      },
    ]);
    mocks.pointTransactionGroupBy.mockResolvedValue([
      { customerId: "c1", _sum: { points: 120 } },
    ]);

    const res = await request(createTestApp()).get("/api/portal/enrollments");

    expect(res.status).toBe(200);
    expect(mocks.customerUpdateMany).toHaveBeenCalledWith({
      where: {
        userId: null,
        email: { equals: "alice@example.com", mode: "insensitive" },
      },
      data: { userId: "cust-user-1" },
    });
    expect(res.body.enrollments).toHaveLength(1);
    expect(res.body.enrollments[0]).toEqual({
      customerId: "c1",
      businessId: "b1",
      firstName: "Alice",
      lastName: "Chen",
      email: "alice@example.com",
      emailOptIn: true,
      unsubscribedAt: null,
      enrolledAt: "2026-05-01T10:00:00.000Z",
      pointsBalance: 120,
      activeRewardsCount: 2,
      business: {
        id: "b1",
        name: "Corner Bakery",
        description: "Fresh bread daily",
        website: "https://bakery.example.com",
      },
    });
    expect(res.body.enrollments[0].notes).toBeUndefined();
    expect(res.body.enrollments[0].tags).toBeUndefined();
    expect(res.body.enrollments[0].ownerId).toBeUndefined();
  });

  it("GET /enrollments/:businessId returns points balance, active rewards, and recent transactions", async () => {
    mocks.customerUpdateMany.mockResolvedValue({ count: 0 });
    mocks.customerFindFirst.mockResolvedValue({
      id: "c1",
      businessId: "b1",
      firstName: "Alice",
      lastName: "Chen",
      email: "alice@example.com",
      emailOptIn: true,
      unsubscribedAt: null,
      createdAt: new Date("2026-05-01T10:00:00.000Z"),
      business: {
        id: "b1",
        name: "Corner Bakery",
        description: "Fresh bread daily",
        website: null,
      },
    });
    mocks.pointTransactionAggregate.mockResolvedValue({ _sum: { points: 75 } });
    mocks.pointTransactionFindMany.mockResolvedValue([
      {
        id: "pt1",
        points: 75,
        type: "EARN",
        reason: "Morning coffee & pastry",
        createdAt: new Date("2026-05-02T09:00:00.000Z"),
      },
    ]);
    mocks.rewardFindMany.mockResolvedValue([
      {
        id: "r1",
        title: "Free Espresso",
        description: "Any single espresso",
        pointsRequired: 100,
      },
    ]);
    mocks.redemptionFindMany.mockResolvedValue([]);

    const res = await request(createTestApp()).get("/api/portal/enrollments/b1");

    expect(res.status).toBe(200);
    expect(res.body.pointsBalance).toBe(75);
    expect(res.body.availablePoints).toBe(75);
    expect(res.body.pendingRedemptions).toEqual([]);
    expect(res.body.rewards).toEqual([
      {
        id: "r1",
        title: "Free Espresso",
        description: "Any single espresso",
        pointsRequired: 100,
      },
    ]);
    expect(res.body.transactions).toHaveLength(1);
    expect(res.body.transactions[0].reason).toBe("Morning coffee & pastry");
  });

  it("GET /enrollments/:businessId returns 404 when customer is not enrolled", async () => {
    mocks.customerUpdateMany.mockResolvedValue({ count: 0 });
    mocks.customerFindFirst.mockResolvedValue(null);

    const res = await request(createTestApp()).get("/api/portal/enrollments/b-missing");

    expect(res.status).toBe(404);
  });

  it("PATCH /enrollments/:businessId/subscription unsubscribes and re-subscribes", async () => {
    mocks.customerUpdateMany.mockResolvedValue({ count: 0 });
    mocks.customerFindFirst.mockResolvedValue({ id: "c1", businessId: "b1" });
    mocks.customerUpdate.mockResolvedValueOnce({
      id: "c1",
      businessId: "b1",
      emailOptIn: false,
      unsubscribedAt: new Date("2026-05-03T12:00:00.000Z"),
    });

    const unsubRes = await request(createTestApp())
      .patch("/api/portal/enrollments/b1/subscription")
      .send({ emailOptIn: false });

    expect(unsubRes.status).toBe(200);
    expect(unsubRes.body.emailOptIn).toBe(false);
    expect(unsubRes.body.unsubscribedAt).toBe("2026-05-03T12:00:00.000Z");

    mocks.customerUpdate.mockResolvedValueOnce({
      id: "c1",
      businessId: "b1",
      emailOptIn: true,
      unsubscribedAt: null,
    });

    const resubRes = await request(createTestApp())
      .patch("/api/portal/enrollments/b1/subscription")
      .send({ emailOptIn: true });

    expect(resubRes.status).toBe(200);
    expect(resubRes.body.emailOptIn).toBe(true);
    expect(resubRes.body.unsubscribedAt).toBeNull();
  });

  it("POST /enrollments/:businessId enrolls customer, notifies business, and awards zero points", async () => {
    mocks.businessFindUnique.mockResolvedValue({
      id: "b1",
      ownerId: "owner-1",
      name: "Corner Bakery",
      verificationStatus: "VERIFIED",
    });
    mocks.customerUpdateMany.mockResolvedValue({ count: 0 });
    mocks.customerFindFirst.mockResolvedValue(null);
    mocks.customerCreate.mockResolvedValue({
      id: "c-new",
      businessId: "b1",
      emailOptIn: true,
      unsubscribedAt: null,
    });
    mocks.notificationCreate.mockResolvedValue({ id: "n1" });

    const res = await request(createTestApp())
      .post("/api/portal/enrollments/b1")
      .send({ firstName: "Alice", lastName: "Chen", emailOptIn: true });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      enrolled: true,
      alreadyEnrolled: false,
      customerId: "c-new",
      businessId: "b1",
      emailOptIn: true,
      unsubscribedAt: null,
    });
    expect(mocks.notificationCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ownerId: "owner-1",
        businessId: "b1",
        customerId: "c-new",
        type: "CUSTOMER_ENROLLED",
      }),
    });
    expect(mocks.pointTransactionCreate).not.toHaveBeenCalled();
  });

  it("POST /enrollments/:businessId/rewards/:rewardId/claim creates a pending claim code and notifies business", async () => {
    mocks.customerUpdateMany.mockResolvedValue({ count: 0 });
    mocks.customerFindFirst.mockResolvedValue({
      id: "c1",
      ownerId: "owner-1",
      businessId: "b1",
      firstName: "Alice",
      lastName: "Chen",
      email: "alice@example.com",
    });
    mocks.rewardFindFirst.mockResolvedValue({
      id: "r1",
      title: "Free Espresso",
      pointsRequired: 100,
      expiresAt: null,
      maxRedemptionsPerCustomer: null,
    });
    mocks.pointTransactionAggregate.mockResolvedValue({ _sum: { points: 150 } });
    mocks.redemptionAggregate.mockResolvedValue({ _sum: { pointsCost: 0 } });
    mocks.redemptionCreate.mockImplementation(async ({ data }: any) => ({
      id: "red-1",
      rewardId: data.rewardId,
      claimCode: data.claimCode,
      pointsCost: data.pointsCost,
      createdAt: new Date("2026-06-01T00:00:00.000Z"),
    }));
    mocks.notificationCreate.mockResolvedValue({ id: "n2" });

    const res = await request(createTestApp()).post(
      "/api/portal/enrollments/b1/rewards/r1/claim",
    );

    expect(res.status).toBe(201);
    expect(res.body.redemption.claimCode).toMatch(/^[23456789A-HJ-NP-Z]{6}$/);
    expect(res.body.availablePoints).toBe(50);
    expect(mocks.notificationCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: "REWARD_CLAIMED",
        businessId: "b1",
      }),
    });
  });
});
