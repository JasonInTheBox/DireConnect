import { Router, type Response } from "express";
import { prisma } from "@direconnect/db";
import {
  createPointTransactionSchema,
  createRewardSchema,
  updateRewardSchema,
} from "@direconnect/validation";
import { requireAuth, type AuthenticatedRequest } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";

function getParam(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function parseExpiresAt(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}T23:59:59.999Z`);
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function ensureOwnedBusiness(
  db: typeof prisma,
  businessId: string | null,
  ownerId: string,
  res: Response,
): Promise<string | null> {
  if (!businessId) {
    res.status(400).json({ error: "Invalid business ID" });
    return null;
  }

  const business = await db.business.findUnique({
    where: { id_ownerId: { id: businessId, ownerId } },
    select: { id: true },
  });

  if (!business) {
    res.status(404).json({ error: "Business not found" });
    return null;
  }

  return business.id;
}

export function createLoyaltyRouter(db: typeof prisma = prisma) {
  const router = Router({ mergeParams: true });

  router.use(requireAuth);

  // --- Rewards CRUD ---

  router.get("/rewards", async (req: AuthenticatedRequest, res) => {
    const ownerId = req.user!.id;
    const businessId = await ensureOwnedBusiness(
      db,
      getParam(req.params.businessId),
      ownerId,
      res,
    );
    if (!businessId) return;

    const rewards = await db.reward.findMany({
      where: { businessId, ownerId },
      orderBy: [{ pointsRequired: "asc" }, { createdAt: "asc" }],
    });

    return res.json(rewards);
  });

  router.post(
    "/rewards",
    validate(createRewardSchema),
    async (req: AuthenticatedRequest, res) => {
      const ownerId = req.user!.id;
      const businessId = await ensureOwnedBusiness(
        db,
        getParam(req.params.businessId),
        ownerId,
        res,
      );
      if (!businessId) return;

      const {
        title,
        description,
        exclusions,
        terms,
        expiresAt,
        maxRedemptionsPerCustomer,
        pointsRequired,
        isActive,
      } = req.body as {
        title: string;
        description?: string;
        exclusions?: string;
        terms?: string;
        expiresAt?: string | null;
        maxRedemptionsPerCustomer?: number | null;
        pointsRequired: number;
        isActive?: boolean;
      };

      const created = await db.reward.create({
        data: {
          ownerId,
          businessId,
          title,
          description: description || null,
          exclusions: exclusions || null,
          terms: terms || null,
          expiresAt: parseExpiresAt(expiresAt),
          maxRedemptionsPerCustomer: maxRedemptionsPerCustomer ?? null,
          pointsRequired,
          isActive: isActive ?? true,
        },
      });

      return res.status(201).json(created);
    },
  );

  router.patch(
    "/rewards/:rewardId",
    validate(updateRewardSchema),
    async (req: AuthenticatedRequest, res) => {
      const ownerId = req.user!.id;
      const businessId = await ensureOwnedBusiness(
        db,
        getParam(req.params.businessId),
        ownerId,
        res,
      );
      if (!businessId) return;

      const rewardId = getParam(req.params.rewardId);
      if (!rewardId) {
        return res.status(400).json({ error: "Invalid reward ID" });
      }

      const existing = await db.reward.findFirst({
        where: { id: rewardId, businessId, ownerId },
        select: { id: true },
      });
      if (!existing) {
        return res.status(404).json({ error: "Reward not found" });
      }

      const {
        title,
        description,
        exclusions,
        terms,
        expiresAt,
        maxRedemptionsPerCustomer,
        pointsRequired,
        isActive,
      } = req.body as {
        title?: string;
        description?: string | null;
        exclusions?: string | null;
        terms?: string | null;
        expiresAt?: string | null;
        maxRedemptionsPerCustomer?: number | null;
        pointsRequired?: number;
        isActive?: boolean;
      };

      const updated = await db.reward.update({
        where: { id: rewardId },
        data: {
          ...(title !== undefined ? { title } : {}),
          ...(description !== undefined
            ? { description: description === "" ? null : description }
            : {}),
          ...(exclusions !== undefined
            ? { exclusions: exclusions === "" ? null : exclusions }
            : {}),
          ...(terms !== undefined ? { terms: terms === "" ? null : terms } : {}),
          ...(expiresAt !== undefined ? { expiresAt: parseExpiresAt(expiresAt) } : {}),
          ...(maxRedemptionsPerCustomer !== undefined
            ? { maxRedemptionsPerCustomer }
            : {}),
          ...(pointsRequired !== undefined ? { pointsRequired } : {}),
          ...(isActive !== undefined ? { isActive } : {}),
        },
      });

      return res.json(updated);
    },
  );

  router.delete("/rewards/:rewardId", async (req: AuthenticatedRequest, res) => {
    const ownerId = req.user!.id;
    const businessId = await ensureOwnedBusiness(
      db,
      getParam(req.params.businessId),
      ownerId,
      res,
    );
    if (!businessId) return;

    const rewardId = getParam(req.params.rewardId);
    if (!rewardId) {
      return res.status(400).json({ error: "Invalid reward ID" });
    }

    const result = await db.reward.deleteMany({
      where: { id: rewardId, businessId, ownerId },
    });

    if (result.count === 0) {
      return res.status(404).json({ error: "Reward not found" });
    }

    return res.status(204).send();
  });

  // --- Business-wide Points Activity Log ---

  router.get("/activities", async (req: AuthenticatedRequest, res) => {
    const ownerId = req.user!.id;
    const businessId = await ensureOwnedBusiness(
      db,
      getParam(req.params.businessId),
      ownerId,
      res,
    );
    if (!businessId) return;

    const customerId =
      typeof req.query.customerId === "string" && req.query.customerId.trim()
        ? req.query.customerId.trim()
        : undefined;
    const rawType =
      typeof req.query.type === "string" ? req.query.type.trim().toUpperCase() : "";
    const type =
      rawType === "EARN" || rawType === "REDEEM" || rawType === "ADJUST"
        ? rawType
        : undefined;

    const activities = await db.pointTransaction.findMany({
      where: {
        businessId,
        ownerId,
        ...(customerId ? { customerId } : {}),
        ...(type ? { type } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        customerId: true,
        points: true,
        type: true,
        reason: true,
        createdAt: true,
        customer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
    });

    return res.json({ activities });
  });

  // --- Customer Points Ledger ---

  router.get("/customers/:customerId/points", async (req: AuthenticatedRequest, res) => {
    const ownerId = req.user!.id;
    const businessId = await ensureOwnedBusiness(
      db,
      getParam(req.params.businessId),
      ownerId,
      res,
    );
    if (!businessId) return;

    const customerId = getParam(req.params.customerId);
    if (!customerId) {
      return res.status(400).json({ error: "Invalid customer ID" });
    }

    const customer = await db.customer.findFirst({
      where: { id: customerId, businessId, ownerId },
      select: { id: true },
    });
    if (!customer) {
      return res.status(404).json({ error: "Customer not found" });
    }

    const [agg, transactions] = await Promise.all([
      db.pointTransaction.aggregate({
        where: { customerId, businessId, ownerId },
        _sum: { points: true },
      }),
      db.pointTransaction.findMany({
        where: { customerId, businessId, ownerId },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    ]);

    return res.json({
      customerId,
      pointsBalance: agg._sum.points ?? 0,
      transactions,
    });
  });

  router.post(
    "/customers/:customerId/points",
    validate(createPointTransactionSchema),
    async (req: AuthenticatedRequest, res) => {
      const ownerId = req.user!.id;
      const businessId = await ensureOwnedBusiness(
        db,
        getParam(req.params.businessId),
        ownerId,
        res,
      );
      if (!businessId) return;

      const customerId = getParam(req.params.customerId);
      if (!customerId) {
        return res.status(400).json({ error: "Invalid customer ID" });
      }

      const customer = await db.customer.findFirst({
        where: { id: customerId, businessId, ownerId },
        select: { id: true },
      });
      if (!customer) {
        return res.status(404).json({ error: "Customer not found" });
      }

      const { points, type, reason } = req.body as {
        points: number;
        type: "EARN" | "REDEEM" | "ADJUST";
        reason: string;
      };

      const result = await db.$transaction(async (tx) => {
        // Serialize point mutations per customer so concurrent REDEEM calls cannot race negative.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`loyalty:points:${customerId}`}))`;

        const agg = await tx.pointTransaction.aggregate({
          where: { customerId, businessId, ownerId },
          _sum: { points: true },
        });
        const currentBalance = agg._sum.points ?? 0;

        if (type === "REDEEM" && currentBalance + points < 0) {
          return {
            error: `Insufficient points balance (${currentBalance} available).`,
          } as const;
        }

        const transaction = await tx.pointTransaction.create({
          data: {
            ownerId,
            businessId,
            customerId,
            points,
            type,
            reason,
          },
        });

        return {
          transaction,
          pointsBalance: currentBalance + points,
        } as const;
      });

      if ("error" in result) {
        return res.status(400).json({ error: result.error });
      }

      return res.status(201).json(result);
    },
  );

  // --- Business Notifications ---

  router.get("/notifications", async (req: AuthenticatedRequest, res) => {
    const ownerId = req.user!.id;
    const businessId = await ensureOwnedBusiness(
      db,
      getParam(req.params.businessId),
      ownerId,
      res,
    );
    if (!businessId) return;

    const [notifications, unreadCount] = await Promise.all([
      db.businessNotification.findMany({
        where: { businessId, ownerId },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      db.businessNotification.count({
        where: { businessId, ownerId, readAt: null },
      }),
    ]);

    return res.json({ notifications, unreadCount });
  });

  router.patch(
    "/notifications/:notificationId/read",
    async (req: AuthenticatedRequest, res) => {
      const ownerId = req.user!.id;
      const businessId = await ensureOwnedBusiness(
        db,
        getParam(req.params.businessId),
        ownerId,
        res,
      );
      if (!businessId) return;

      const notificationId = getParam(req.params.notificationId);
      if (!notificationId) {
        return res.status(400).json({ error: "Invalid notification ID" });
      }

      const existing = await db.businessNotification.findFirst({
        where: { id: notificationId, businessId, ownerId },
        select: { id: true, readAt: true },
      });
      if (!existing) {
        return res.status(404).json({ error: "Notification not found" });
      }

      const updated = await db.businessNotification.update({
        where: { id: notificationId },
        data: { readAt: existing.readAt ?? new Date() },
      });

      return res.json(updated);
    },
  );

  router.post("/notifications/read-all", async (req: AuthenticatedRequest, res) => {
    const ownerId = req.user!.id;
    const businessId = await ensureOwnedBusiness(
      db,
      getParam(req.params.businessId),
      ownerId,
      res,
    );
    if (!businessId) return;

    const result = await db.businessNotification.updateMany({
      where: { businessId, ownerId, readAt: null },
      data: { readAt: new Date() },
    });

    return res.json({ markedRead: result.count });
  });

  // --- Reward Redemptions (In-store Claim Code Fulfillment) ---

  router.get("/redemptions", async (req: AuthenticatedRequest, res) => {
    const ownerId = req.user!.id;
    const businessId = await ensureOwnedBusiness(
      db,
      getParam(req.params.businessId),
      ownerId,
      res,
    );
    if (!businessId) return;

    const redemptions = await db.rewardRedemption.findMany({
      where: { businessId, ownerId },
      orderBy: [{ createdAt: "desc" }],
      take: 50,
      select: {
        id: true,
        claimCode: true,
        pointsCost: true,
        status: true,
        fulfilledAt: true,
        cancelledAt: true,
        createdAt: true,
        customer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        reward: {
          select: {
            id: true,
            title: true,
          },
        },
      },
    });

    return res.json({ redemptions });
  });

  async function fulfillPendingRedemption(
    businessId: string,
    ownerId: string,
    where: { id: string } | { claimCode: string },
  ) {
    const redemption = await db.rewardRedemption.findFirst({
      where: { ...where, businessId, ownerId },
      select: {
        id: true,
        customerId: true,
        claimCode: true,
        pointsCost: true,
        status: true,
        reward: { select: { title: true } },
      },
    });

    if (!redemption) {
      return { status: 404, error: "Claim code not found for this business." } as const;
    }

    if (redemption.status !== "PENDING") {
      return {
        status: 400,
        error: `Claim ${redemption.claimCode} is already ${redemption.status.toLowerCase()}.`,
      } as const;
    }

    const txResult = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`loyalty:points:${redemption.customerId}`}))`;

      const current = await tx.rewardRedemption.findUnique({
        where: { id: redemption.id },
        select: { status: true },
      });
      if (!current || current.status !== "PENDING") {
        return {
          status: 400,
          error: `Claim ${redemption.claimCode} is no longer pending.`,
        } as const;
      }

      const agg = await tx.pointTransaction.aggregate({
        where: { customerId: redemption.customerId, businessId, ownerId },
        _sum: { points: true },
      });
      const currentBalance = agg._sum.points ?? 0;

      if (currentBalance < redemption.pointsCost) {
        return {
          status: 400,
          error: `Insufficient points balance (${currentBalance} available, ${redemption.pointsCost} required).`,
        } as const;
      }

      const fulfilled = await tx.rewardRedemption.update({
        where: { id: redemption.id },
        data: {
          status: "FULFILLED",
          fulfilledAt: new Date(),
        },
      });

      const transaction = await tx.pointTransaction.create({
        data: {
          ownerId,
          businessId,
          customerId: redemption.customerId,
          points: -redemption.pointsCost,
          type: "REDEEM",
          reason: `Redeemed: ${redemption.reward.title} (${redemption.claimCode})`,
        },
      });

      return {
        status: 200,
        redemption: fulfilled,
        transaction,
        pointsBalance: currentBalance - redemption.pointsCost,
      } as const;
    });

    return txResult;
  }

  router.post("/redemptions/fulfill-code", async (req: AuthenticatedRequest, res) => {
    const ownerId = req.user!.id;
    const businessId = await ensureOwnedBusiness(
      db,
      getParam(req.params.businessId),
      ownerId,
      res,
    );
    if (!businessId) return;

    const rawCode =
      typeof req.body?.claimCode === "string"
        ? req.body.claimCode.trim().toUpperCase()
        : "";
    if (!rawCode) {
      return res.status(400).json({ error: "Enter a claim code." });
    }

    const result = await fulfillPendingRedemption(businessId, ownerId, {
      claimCode: rawCode,
    });
    if ("error" in result) {
      return res.status(result.status).json({ error: result.error });
    }

    return res.json({
      redemption: result.redemption,
      transaction: result.transaction,
      pointsBalance: result.pointsBalance,
    });
  });

  router.post(
    "/redemptions/:redemptionId/fulfill",
    async (req: AuthenticatedRequest, res) => {
      const ownerId = req.user!.id;
      const businessId = await ensureOwnedBusiness(
        db,
        getParam(req.params.businessId),
        ownerId,
        res,
      );
      if (!businessId) return;

      const redemptionId = getParam(req.params.redemptionId);
      if (!redemptionId) {
        return res.status(400).json({ error: "Invalid redemption ID" });
      }

      const result = await fulfillPendingRedemption(businessId, ownerId, {
        id: redemptionId,
      });
      if ("error" in result) {
        return res.status(result.status).json({ error: result.error });
      }

      return res.json({
        redemption: result.redemption,
        transaction: result.transaction,
        pointsBalance: result.pointsBalance,
      });
    },
  );

  router.post(
    "/redemptions/:redemptionId/cancel",
    async (req: AuthenticatedRequest, res) => {
      const ownerId = req.user!.id;
      const businessId = await ensureOwnedBusiness(
        db,
        getParam(req.params.businessId),
        ownerId,
        res,
      );
      if (!businessId) return;

      const redemptionId = getParam(req.params.redemptionId);
      if (!redemptionId) {
        return res.status(400).json({ error: "Invalid redemption ID" });
      }

      const result = await db.rewardRedemption.updateMany({
        where: { id: redemptionId, businessId, ownerId, status: "PENDING" },
        data: { status: "CANCELLED", cancelledAt: new Date() },
      });

      if (result.count === 0) {
        return res.status(404).json({ error: "Pending redemption not found" });
      }

      return res.json({ cancelled: true });
    },
  );

  return router;
}

export const loyaltyRouter = createLoyaltyRouter();
