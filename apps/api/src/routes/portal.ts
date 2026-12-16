import crypto from "node:crypto";
import { Router, type ErrorRequestHandler, type Response } from "express";
import { prisma } from "@direconnect/db";
import { updatePortalSubscriptionSchema } from "@direconnect/validation";
import { requireAuth, type AuthenticatedRequest } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import { lockCustomerPoints } from "../lib/loyaltyLock.js";

const CLAIM_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function generateClaimCode(): string {
  const bytes = crypto.randomBytes(6);
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += CLAIM_CODE_ALPHABET[bytes[i]! % CLAIM_CODE_ALPHABET.length];
  }
  return code;
}

function getVerifiedPortalUser(
  req: AuthenticatedRequest,
  res: Response,
): { id: string; email: string } | null {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }

  if (!req.user.emailConfirmed) {
    res.status(403).json({
      error: "Please verify your email address before accessing the customer portal.",
    });
    return null;
  }

  const email = req.user.email?.trim().toLowerCase();
  if (!email) {
    res.status(400).json({ error: "Authenticated account has no email address." });
    return null;
  }

  return { id: req.user.id, email };
}

async function linkCustomerRecordsByEmail(
  db: typeof prisma,
  userId: string,
  email: string,
) {
  await db.customer.updateMany({
    where: {
      userId: null,
      email,
      business: { customers: { none: { userId } } },
    },
    data: {
      userId,
    },
  });
}

export function createPortalRouter(db: typeof prisma = prisma) {
  const router = Router();

  router.use(requireAuth);

  // List all businesses the authenticated customer is enrolled in, with email subscription state and points balance.
  router.get("/enrollments", async (req: AuthenticatedRequest, res) => {
    const user = getVerifiedPortalUser(req, res);
    if (!user) return;

    await linkCustomerRecordsByEmail(db, user.id, user.email);

    const customers = await db.customer.findMany({
      where: { email: user.email, userId: user.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        businessId: true,
        firstName: true,
        lastName: true,
        email: true,
        emailOptIn: true,
        unsubscribedAt: true,
        createdAt: true,
        business: {
          select: {
            id: true,
            name: true,
            description: true,
            website: true,
            _count: {
              select: {
                rewards: {
                  where: { isActive: true },
                },
              },
            },
          },
        },
      },
    });

    const customerIds = customers.map((c) => c.id);
    const pointSums =
      customerIds.length > 0
        ? await db.pointTransaction.groupBy({
            by: ["customerId"],
            where: { customerId: { in: customerIds } },
            _sum: { points: true },
          })
        : [];

    const balanceByCustomerId = new Map<string, number>();
    for (const row of pointSums) {
      balanceByCustomerId.set(row.customerId, row._sum.points ?? 0);
    }

    const enrollments = customers.map((c) => ({
      customerId: c.id,
      businessId: c.businessId,
      firstName: c.firstName,
      lastName: c.lastName,
      email: c.email,
      emailOptIn: c.emailOptIn,
      unsubscribedAt: c.unsubscribedAt,
      enrolledAt: c.createdAt,
      pointsBalance: balanceByCustomerId.get(c.id) ?? 0,
      activeRewardsCount: c.business._count.rewards,
      business: {
        id: c.business.id,
        name: c.business.name,
        description: c.business.description,
        website: c.business.website,
      },
    }));

    return res.json({ enrollments });
  });

  // Get a single enrolled business with points balance, recent point transactions, and active rewards catalog.
  router.get("/enrollments/:businessId", async (req: AuthenticatedRequest, res) => {
    const user = getVerifiedPortalUser(req, res);
    if (!user) return;

    const businessId = typeof req.params.businessId === "string" ? req.params.businessId : "";
    if (!businessId) {
      return res.status(400).json({ error: "Invalid business ID" });
    }

    await linkCustomerRecordsByEmail(db, user.id, user.email);

    const customer = await db.customer.findFirst({
      where: {
        userId: user.id,
        email: user.email,
        businessId,
      },
      select: {
        id: true,
        businessId: true,
        firstName: true,
        lastName: true,
        email: true,
        emailOptIn: true,
        unsubscribedAt: true,
        createdAt: true,
        business: {
          select: {
            id: true,
            name: true,
            description: true,
            website: true,
          },
        },
      },
    });

    if (!customer) {
      return res.status(404).json({ error: "Enrollment not found" });
    }

    const [pointsAgg, transactions, rewards, pendingRedemptions] = await Promise.all([
      db.pointTransaction.aggregate({
        where: { customerId: customer.id },
        _sum: { points: true },
      }),
      db.pointTransaction.findMany({
        where: { customerId: customer.id },
        orderBy: { createdAt: "desc" },
        take: 200,
        select: {
          id: true,
          points: true,
          type: true,
          reason: true,
          createdAt: true,
        },
      }),
      db.reward.findMany({
        where: {
          businessId: customer.businessId,
          isActive: true,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        orderBy: [{ pointsRequired: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          title: true,
          description: true,
          exclusions: true,
          terms: true,
          expiresAt: true,
          maxRedemptionsPerCustomer: true,
          pointsRequired: true,
        },
      }),
      db.rewardRedemption.findMany({
        where: {
          customerId: customer.id,
          status: "PENDING",
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          rewardId: true,
          claimCode: true,
          pointsCost: true,
          createdAt: true,
          reward: {
            select: {
              title: true,
            },
          },
        },
      }),
    ]);

    const pointsBalance = pointsAgg._sum.points ?? 0;
    const reservedPoints = pendingRedemptions.reduce((sum, r) => sum + r.pointsCost, 0);

    return res.json({
      enrollment: {
        customerId: customer.id,
        businessId: customer.businessId,
        firstName: customer.firstName,
        lastName: customer.lastName,
        email: customer.email,
        emailOptIn: customer.emailOptIn,
        unsubscribedAt: customer.unsubscribedAt,
        enrolledAt: customer.createdAt,
      },
      business: customer.business,
      pointsBalance,
      availablePoints: Math.max(0, pointsBalance - reservedPoints),
      rewards,
      pendingRedemptions: pendingRedemptions.map((r) => ({
        id: r.id,
        rewardId: r.rewardId,
        rewardTitle: r.reward.title,
        claimCode: r.claimCode,
        pointsCost: r.pointsCost,
        createdAt: r.createdAt,
      })),
      transactions,
    });
  });

  // Toggle email campaign subscription for an enrolled business.
  router.patch(
    "/enrollments/:businessId/subscription",
    validate(updatePortalSubscriptionSchema),
    async (req: AuthenticatedRequest, res) => {
      const user = getVerifiedPortalUser(req, res);
      if (!user) return;

      const businessId = typeof req.params.businessId === "string" ? req.params.businessId : "";
      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      await linkCustomerRecordsByEmail(db, user.id, user.email);

      const customer = await db.customer.findFirst({
        where: {
          userId: user.id,
          email: user.email,
          businessId,
        },
        select: { id: true, businessId: true },
      });

      if (!customer) {
        return res.status(404).json({ error: "Enrollment not found" });
      }

      const { emailOptIn } = req.body as { emailOptIn: boolean };
      const updated = await db.customer.update({
        where: { id: customer.id, userId: user.id, email: user.email },
        data: {
          emailOptIn,
          consentOrigin: "portal",
          unsubscribedAt: emailOptIn ? null : new Date(),
        },
        select: {
          id: true,
          businessId: true,
          emailOptIn: true,
          unsubscribedAt: true,
        },
      });

      return res.json({
        customerId: updated.id,
        businessId: updated.businessId,
        emailOptIn: updated.emailOptIn,
        unsubscribedAt: updated.unsubscribedAt,
      });
    },
  );

  // Enroll the authenticated customer into a business. Notifies the business; starts at 0 points.
  router.post("/enrollments/:businessId", async (req: AuthenticatedRequest, res) => {
    const user = getVerifiedPortalUser(req, res);
    if (!user) return;

    const businessId = typeof req.params.businessId === "string" ? req.params.businessId : "";
    if (!businessId) {
      return res.status(400).json({ error: "Invalid business ID" });
    }

    const business = await db.business.findUnique({
      where: { id: businessId },
      select: { id: true, ownerId: true, name: true, verificationStatus: true, isPublic: true },
    });

    if (!business?.isPublic) {
      return res.status(404).json({ error: "Business not found" });
    }

    if (business.verificationStatus !== "VERIFIED") {
      return res.status(403).json({
        error: "This business is not verified for customer enrollments yet.",
      });
    }

    await linkCustomerRecordsByEmail(db, user.id, user.email);

    const existing = await db.customer.findFirst({
      where: {
        businessId: business.id,
        userId: user.id,
        email: user.email,
      },
      select: {
        id: true,
        businessId: true,
        emailOptIn: true,
        unsubscribedAt: true,
      },
    });

    if (existing) {
      return res.status(200).json({
        enrolled: true,
        alreadyEnrolled: true,
        customerId: existing.id,
        businessId: existing.businessId,
        emailOptIn: existing.emailOptIn,
        unsubscribedAt: existing.unsubscribedAt,
      });
    }

    const emailLocalPart = user.email.split("@")[0] ?? "Customer";
    const rawFirstName =
      typeof req.body?.firstName === "string" && req.body.firstName.trim().length > 0
        ? req.body.firstName.trim().slice(0, 100)
        : emailLocalPart.slice(0, 100);
    const rawLastName =
      typeof req.body?.lastName === "string" && req.body.lastName.trim().length > 0
        ? req.body.lastName.trim().slice(0, 100)
        : null;
    const emailOptIn = req.body?.emailOptIn === true;

    const created = await db.customer.create({
      data: {
        ownerId: business.ownerId,
        businessId: business.id,
        userId: user.id,
        firstName: rawFirstName,
        lastName: rawLastName,
        email: user.email,
        emailOptIn,
        consentOrigin: "portal",
        smsOptIn: false,
        unsubscribedAt: emailOptIn ? null : new Date(),
        unsubscribeToken: crypto.randomUUID(),
        tags: ["Customer portal"],
      },
      select: {
        id: true,
        businessId: true,
        emailOptIn: true,
        unsubscribedAt: true,
      },
    });

    const displayName = [rawFirstName, rawLastName].filter(Boolean).join(" ");
    await db.businessNotification.create({
      data: {
        ownerId: business.ownerId,
        businessId: business.id,
        customerId: created.id,
        type: "CUSTOMER_ENROLLED",
        message: `${displayName} (${user.email}) enrolled in ${business.name}.`,
      },
    });

    return res.status(201).json({
      enrolled: true,
      alreadyEnrolled: false,
      customerId: created.id,
      businessId: created.businessId,
      emailOptIn: created.emailOptIn,
      unsubscribedAt: created.unsubscribedAt,
    });
  });

  // Claim an unlocked reward to generate a one-time in-store claim code.
  router.post(
    "/enrollments/:businessId/rewards/:rewardId/claim",
    async (req: AuthenticatedRequest, res) => {
      const user = getVerifiedPortalUser(req, res);
      if (!user) return;

      const businessId =
        typeof req.params.businessId === "string" ? req.params.businessId : "";
      const rewardId =
        typeof req.params.rewardId === "string" ? req.params.rewardId : "";
      if (!businessId || !rewardId) {
        return res.status(400).json({ error: "Invalid business or reward ID" });
      }

      await linkCustomerRecordsByEmail(db, user.id, user.email);

      const customer = await db.customer.findFirst({
        where: { email: user.email, userId: user.id, businessId },
        select: {
          id: true,
          ownerId: true,
          businessId: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      });

      if (!customer) {
        return res.status(404).json({ error: "Enrollment not found" });
      }

      const reward = await db.reward.findFirst({
        where: { id: rewardId, businessId, isActive: true },
        select: {
          id: true,
          title: true,
          pointsRequired: true,
          expiresAt: true,
          maxRedemptionsPerCustomer: true,
        },
      });

      if (!reward) {
        return res.status(404).json({ error: "Reward not found" });
      }

      if (reward.expiresAt && reward.expiresAt <= new Date()) {
        return res.status(400).json({ error: `"${reward.title}" has expired.` });
      }

      const outcome = await db.$transaction(async (tx) => {
        await lockCustomerPoints(tx, customer.id);

        if (reward.maxRedemptionsPerCustomer !== null) {
          const priorClaims = await tx.rewardRedemption.count({
            where: {
              customerId: customer.id,
              rewardId: reward.id,
              status: { in: ["PENDING", "FULFILLED"] },
            },
          });
          if (priorClaims >= reward.maxRedemptionsPerCustomer) {
            return {
              error: `You have reached the limit of ${reward.maxRedemptionsPerCustomer} claim(s) for "${reward.title}".`,
            } as const;
          }
        }

        const [pointsAgg, pendingAgg] = await Promise.all([
          tx.pointTransaction.aggregate({
            where: { customerId: customer.id },
            _sum: { points: true },
          }),
          tx.rewardRedemption.aggregate({
            where: { customerId: customer.id, status: "PENDING" },
            _sum: { pointsCost: true },
          }),
        ]);

        const pointsBalance = pointsAgg._sum.points ?? 0;
        const reservedPoints = pendingAgg._sum.pointsCost ?? 0;
        const availablePoints = pointsBalance - reservedPoints;

        if (availablePoints < reward.pointsRequired) {
          return {
            error: `You need ${reward.pointsRequired} available points to claim "${reward.title}" (${Math.max(0, availablePoints)} available).`,
          } as const;
        }

        const claimCode = generateClaimCode();
        const redemption = await tx.rewardRedemption.create({
          data: {
            ownerId: customer.ownerId,
            businessId: customer.businessId,
            customerId: customer.id,
            rewardId: reward.id,
            claimCode,
            pointsCost: reward.pointsRequired,
            status: "PENDING",
          },
          select: {
            id: true,
            rewardId: true,
            claimCode: true,
            pointsCost: true,
            createdAt: true,
          },
        });

        const displayName = [customer.firstName, customer.lastName]
          .filter(Boolean)
          .join(" ");
        await tx.businessNotification.create({
          data: {
            ownerId: customer.ownerId,
            businessId: customer.businessId,
            customerId: customer.id,
            type: "REWARD_CLAIMED",
            message: `${displayName} claimed "${reward.title}" (${claimCode}, ${reward.pointsRequired} pts).`,
          },
        });

        return {
          redemption: {
            ...redemption,
            rewardTitle: reward.title,
          },
          availablePoints: availablePoints - reward.pointsRequired,
        } as const;
      });

      if ("error" in outcome) {
        return res.status(400).json({ error: outcome.error });
      }

      return res.status(201).json(outcome);
    },
  );

  // Cancel a customer's own pending reward claim code, releasing reserved points.
  router.delete(
    "/enrollments/:businessId/redemptions/:redemptionId",
    async (req: AuthenticatedRequest, res) => {
      const user = getVerifiedPortalUser(req, res);
      if (!user) return;

      const businessId =
        typeof req.params.businessId === "string" ? req.params.businessId : "";
      const redemptionId =
        typeof req.params.redemptionId === "string" ? req.params.redemptionId : "";
      if (!businessId || !redemptionId) {
        return res.status(400).json({ error: "Invalid business or redemption ID" });
      }

      await linkCustomerRecordsByEmail(db, user.id, user.email);

      const customer = await db.customer.findFirst({
        where: { email: user.email, userId: user.id, businessId },
        select: { id: true },
      });
      if (!customer) {
        return res.status(404).json({ error: "Enrollment not found" });
      }

      const result = await db.rewardRedemption.updateMany({
        where: {
          id: redemptionId,
          customerId: customer.id,
          businessId,
          status: "PENDING",
        },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
        },
      });

      if (result.count === 0) {
        return res.status(404).json({ error: "Pending claim not found" });
      }

      return res.status(204).send();
    },
  );

  // A second enrollment may race this request, or the address may already
  // belong to a different account. Never expose that account's details.
  const handleConflict: ErrorRequestHandler = (error, _req, res, next) => {
    if (error?.code === "P2002") {
      return res.status(409).json({ error: "Enrollment conflict. Refresh your enrollments." });
    }
    next(error);
  };
  router.use(handleConflict);
  return router;
}

export const portalRouter = createPortalRouter();
