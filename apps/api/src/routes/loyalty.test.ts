import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createLoyaltyRouter } from "./loyalty.ts";

vi.mock("../middleware/requireAuth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = {
      id: "owner-1",
      email: "owner@example.com",
      emailConfirmed: true,
    };
    next();
  },
}));

const mocks = {
  businessFindUnique: vi.fn(),
  rewardFindMany: vi.fn(),
  rewardCreate: vi.fn(),
  rewardFindFirst: vi.fn(),
  rewardUpdate: vi.fn(),
  rewardDeleteMany: vi.fn(),
  customerFindFirst: vi.fn(),
  executeRaw: vi.fn(),
  pointTransactionAggregate: vi.fn(),
  pointTransactionFindMany: vi.fn(),
  pointTransactionCreate: vi.fn(),
  notificationFindMany: vi.fn(),
  notificationCount: vi.fn(),
  notificationFindFirst: vi.fn(),
  notificationUpdate: vi.fn(),
  notificationUpdateMany: vi.fn(),
  redemptionFindMany: vi.fn(),
  redemptionFindFirst: vi.fn(),
  redemptionUpdate: vi.fn(),
  redemptionUpdateMany: vi.fn(),
};

function createTestApp() {
  const txMock = {
    $executeRaw: mocks.executeRaw,
    pointTransaction: {
      aggregate: mocks.pointTransactionAggregate,
      findMany: mocks.pointTransactionFindMany,
      create: mocks.pointTransactionCreate,
    },
    rewardRedemption: {
      updateManyAndReturn: mocks.redemptionUpdate,
    },
  };
  const app = express();
  app.use(express.json());
  app.use(
    "/api/businesses/:businessId",
    createLoyaltyRouter({
      $transaction: async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock),
      business: { findUnique: mocks.businessFindUnique },
      reward: {
        findMany: mocks.rewardFindMany,
        create: mocks.rewardCreate,
        findFirst: mocks.rewardFindFirst,
        update: mocks.rewardUpdate,
        deleteMany: mocks.rewardDeleteMany,
      },
      customer: { findFirst: mocks.customerFindFirst },
      pointTransaction: {
        aggregate: mocks.pointTransactionAggregate,
        findMany: mocks.pointTransactionFindMany,
        create: mocks.pointTransactionCreate,
      },
      businessNotification: {
        findMany: mocks.notificationFindMany,
        count: mocks.notificationCount,
        findFirst: mocks.notificationFindFirst,
        update: mocks.notificationUpdate,
        updateMany: mocks.notificationUpdateMany,
      },
      rewardRedemption: {
        findMany: mocks.redemptionFindMany,
        findFirst: mocks.redemptionFindFirst,
        updateMany: mocks.redemptionUpdateMany,
      },
    } as any),
  );
  return app;
}

describe("business loyalty & notifications routes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.businessFindUnique.mockResolvedValue({ id: "b1" });
  });

  it("creates and lists rewards for an owned business", async () => {
    mocks.rewardCreate.mockResolvedValue({
      id: "r1",
      ownerId: "owner-1",
      businessId: "b1",
      title: "Free Latte",
      description: "Any 12oz latte",
      pointsRequired: 100,
      isActive: true,
    });

    const createRes = await request(createTestApp())
      .post("/api/businesses/b1/rewards")
      .send({ title: "Free Latte", description: "Any 12oz latte", pointsRequired: 100 });

    expect(createRes.status).toBe(201);
    expect(createRes.body.title).toBe("Free Latte");

    mocks.rewardFindMany.mockResolvedValue([createRes.body]);
    const listRes = await request(createTestApp()).get("/api/businesses/b1/rewards");
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
  });

  it("awards points and prevents REDEEM from exceeding available balance", async () => {
    mocks.customerFindFirst.mockResolvedValue({ id: "c1" });
    mocks.pointTransactionAggregate.mockResolvedValueOnce({ _sum: { points: 50 } });
    mocks.pointTransactionCreate.mockResolvedValue({
      id: "pt1",
      points: 25,
      type: "EARN",
      reason: "Order #104",
    });

    const earnRes = await request(createTestApp())
      .post("/api/businesses/b1/customers/c1/points")
      .send({ points: 25, type: "EARN", reason: "Order #104" });

    expect(earnRes.status).toBe(201);
    expect(earnRes.body.pointsBalance).toBe(75);
    expect(mocks.executeRaw).toHaveBeenCalledTimes(1);

    mocks.pointTransactionAggregate.mockResolvedValueOnce({ _sum: { points: 75 } });
    const badRedeemRes = await request(createTestApp())
      .post("/api/businesses/b1/customers/c1/points")
      .send({ points: -100, type: "REDEEM", reason: "Free Latte" });

    expect(badRedeemRes.status).toBe(400);
    expect(badRedeemRes.body.error).toContain("Insufficient points balance");
  });

  it("lists and marks enrollment notifications as read", async () => {
    mocks.notificationFindMany.mockResolvedValue([
      {
        id: "n1",
        type: "CUSTOMER_ENROLLED",
        message: "Alice (alice@example.com) signed up for Corner Bakery.",
        readAt: null,
      },
    ]);
    mocks.notificationCount.mockResolvedValue(1);

    const listRes = await request(createTestApp()).get("/api/businesses/b1/notifications");
    expect(listRes.status).toBe(200);
    expect(listRes.body.unreadCount).toBe(1);
    expect(listRes.body.notifications).toHaveLength(1);

    mocks.notificationUpdateMany.mockResolvedValue({ count: 1 });
    const readAllRes = await request(createTestApp()).post(
      "/api/businesses/b1/notifications/read-all",
    );
    expect(readAllRes.status).toBe(200);
    expect(readAllRes.body).toEqual({ markedRead: 1 });
  });

  it("returns 404 when business is not owned by the authenticated user", async () => {
    mocks.businessFindUnique.mockResolvedValue(null);

    const res = await request(createTestApp()).get("/api/businesses/b-other/rewards");
    expect(res.status).toBe(404);
  });

  it("fulfills a pending claim code and atomically deducts points", async () => {
    mocks.redemptionFindFirst.mockResolvedValue({
      id: "red-1",
      customerId: "c1",
      claimCode: "DC-XYZ123",
      pointsCost: 100,
      status: "PENDING",
      reward: { title: "Free Latte" },
    });
    mocks.pointTransactionAggregate.mockResolvedValue({ _sum: { points: 140 } });
    mocks.redemptionUpdate.mockResolvedValue([{
      id: "red-1",
      claimCode: "DC-XYZ123",
      status: "FULFILLED",
    }]);
    mocks.pointTransactionCreate.mockResolvedValue({
      id: "pt-redeem-1",
      points: -100,
      type: "REDEEM",
      reason: "Redeemed: Free Latte (DC-XYZ123)",
    });

    const res = await request(createTestApp())
      .post("/api/businesses/b1/redemptions/fulfill-code")
      .send({ claimCode: "dc-xyz123" });

    expect(res.status).toBe(200);
    expect(res.body.pointsBalance).toBe(40);
    expect(res.body.redemption.status).toBe("FULFILLED");
    expect(mocks.executeRaw).toHaveBeenCalledTimes(1);
  });

  it("does not debit a claim cancelled after the initial read", async () => {
    mocks.redemptionFindFirst.mockResolvedValue({
      id: "red-1", customerId: "c1", claimCode: "XYZ123", pointsCost: 100,
      status: "PENDING", reward: { title: "Free Latte" },
    });
    mocks.pointTransactionAggregate.mockResolvedValue({ _sum: { points: 140 } });
    mocks.redemptionUpdate.mockResolvedValue([]);

    const res = await request(createTestApp())
      .post("/api/businesses/b1/redemptions/fulfill-code")
      .send({ claimCode: "XYZ123" });

    expect(mocks.redemptionUpdate).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "red-1", status: "PENDING" },
    }));
    expect(res.status).toBe(409);
    expect(mocks.pointTransactionCreate).not.toHaveBeenCalled();
  });

  it("persists reward exclusions, terms, expiresAt, and maxRedemptionsPerCustomer", async () => {
    mocks.rewardCreate.mockResolvedValue({
      id: "r2",
      title: "Summer Cold Brew",
      exclusions: "Excludes nitro",
      terms: "In-store only",
      expiresAt: new Date("2027-08-31T23:59:59.999Z"),
      maxRedemptionsPerCustomer: 2,
      pointsRequired: 80,
      isActive: true,
    });

    const res = await request(createTestApp())
      .post("/api/businesses/b1/rewards")
      .send({
        title: "Summer Cold Brew",
        exclusions: "Excludes nitro",
        terms: "In-store only",
        expiresAt: "2027-08-31",
        maxRedemptionsPerCustomer: 2,
        pointsRequired: 80,
      });

    expect(res.status).toBe(201);
    expect(mocks.rewardCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        exclusions: "Excludes nitro",
        terms: "In-store only",
        maxRedemptionsPerCustomer: 2,
      }),
    });
  });

  it("GET /activities filters business points activity by customerId and type", async () => {
    mocks.pointTransactionFindMany.mockResolvedValue([
      {
        id: "tx-1",
        customerId: "c1",
        points: 25,
        type: "EARN",
        reason: "In-store visit",
        createdAt: new Date("2026-06-01T12:00:00.000Z"),
        customer: { id: "c1", firstName: "Alice", lastName: "Chen", email: "alice@example.com" },
      },
    ]);

    const res = await request(createTestApp()).get(
      "/api/businesses/b1/activities?customerId=c1&type=earn",
    );

    expect(res.status).toBe(200);
    expect(res.body.activities).toHaveLength(1);
    expect(mocks.pointTransactionFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          businessId: "b1",
          ownerId: "owner-1",
          customerId: "c1",
          type: "EARN",
        }),
      }),
    );
  });
});
