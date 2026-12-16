import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@direconnect/db";
import { createPortalRouter } from "../apps/api/src/routes/portal.ts";
import { createLoyaltyRouter } from "../apps/api/src/routes/loyalty.ts";

const getUser = vi.hoisted(() => vi.fn());
vi.mock("../apps/api/src/lib/supabase.js", () => ({
  supabase: { auth: { getUser } },
}));

const ownerId = randomUUID();
const userId = randomUUID();
const email = `customer-${userId}@example.test`;
let businessId: string;

beforeEach(async () => {
  const url = new URL(process.env.DATABASE_URL!);
  if (url.host !== "127.0.0.1:55432" || url.pathname !== "/direconnect_test") {
    throw new Error(
      "Identity tests require the isolated local PostgreSQL test database.",
    );
  }
  getUser.mockImplementation(async (token: string) => ({
    data: {
      user: {
        id: token === "owner" ? ownerId : userId,
        email: token === "mixed" ? email.toUpperCase() : email,
        email_confirmed_at: new Date().toISOString(),
      },
    },
    error: null,
  }));
  const business = await prisma.business.create({
    data: { ownerId, name: "Identity test", verificationStatus: "VERIFIED" },
  });
  businessId = business.id;
  return async () => {
    await prisma.business.delete({ where: { id: business.id, ownerId } });
    await prisma.consentEvent.deleteMany({
      where: { businessId: business.id },
    });
  };
});

it("concurrent mixed-case enrollments produce one profile and one notification", async () => {
  // Hold the first INSERT until both requests have observed an empty business.
  const ready = Promise.withResolvers<void>();
  let arrivals = 0;
  const db = prisma.$extends({
    query: {
      customer: {
        async create({ args, query }) {
          if (++arrivals === 2) ready.resolve();
          await ready.promise;
          return query(args);
        },
      },
    },
  });
  const app = express();
  app.use(express.json());
  app.use(createPortalRouter(db as typeof prisma));
  const results = await Promise.all(
    ["mixed", "lower"].map((token) =>
      request(app)
        .post(`/enrollments/${businessId}`)
        .auth(token, { type: "bearer" })
        .send({ emailOptIn: true }),
    ),
  );
  expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
  expect(
    await prisma.customer.findMany({ where: { businessId } }),
  ).toMatchObject([{ userId, email, emailOptIn: true }]);
  expect(
    await prisma.businessNotification.count({ where: { businessId } }),
  ).toBe(1);
});

it.each(["owner", "portal"])(
  "%s cancellation wins between balance read and debit",
  async (actor) => {
    const customer = await prisma.customer.create({
      data: { businessId, ownerId, userId, email, firstName: "Alice" },
    });
    const customerId = customer.id;
    const reward = await prisma.reward.create({
      data: { businessId, ownerId, title: "Coffee", pointsRequired: 100 },
    });
    await prisma.pointTransaction.create({
      data: {
        businessId,
        ownerId,
        customerId,
        type: "EARN",
        reason: "Visit",
        points: 200,
      },
    });
    const claim = await prisma.rewardRedemption.create({
      data: {
        businessId,
        ownerId,
        customerId,
        rewardId: reward.id,
        claimCode: randomUUID(),
        pointsCost: 100,
      },
    });

    const app = express();
    const path = `/businesses/${businessId}/redemptions/${claim.id}`;
    const db = prisma.$extends({
      query: {
        pointTransaction: {
          async aggregate({ args, query }) {
            const balance = await query(args);
            // Let cancellation commit on a separate connection while the real
            // fulfillment transaction still holds the points advisory lock.
            if (actor === "owner") {
              await request(app)
                .post(`${path}/cancel`)
                .auth("owner", { type: "bearer" })
                .expect(200);
            } else {
              await request(app)
                .delete(`/enrollments/${businessId}/redemptions/${claim.id}`)
                .auth("customer", { type: "bearer" })
                .expect(204);
            }
            return balance;
          },
        },
      },
    });
    app.use(
      "/businesses/:businessId",
      createLoyaltyRouter(db as typeof prisma),
    );
    app.use(createPortalRouter());
    await request(app)
      .post(`${path}/fulfill`)
      .auth("owner", { type: "bearer" })
      .expect(409);
    expect(
      await prisma.rewardRedemption.findUnique({ where: { id: claim.id } }),
    ).toMatchObject({
      status: "CANCELLED",
      fulfilledAt: null,
    });
    expect(
      await prisma.pointTransaction.count({
        where: { customerId, type: "REDEEM" },
      }),
    ).toBe(0);
  },
);
