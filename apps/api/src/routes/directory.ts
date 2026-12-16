import { Router } from "express";
import { prisma } from "@direconnect/db";

export function createDirectoryRouter(db: typeof prisma = prisma) {
  const router = Router();

  // List verified public businesses with optional search (q) and category filter.
  router.get("/businesses", async (req, res) => {
    const rawQ =
      typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
    const rawCategory =
      typeof req.query.category === "string"
        ? req.query.category.trim().slice(0, 60)
        : "";

    const where: Record<string, unknown> = {
      isPublic: true,
      verificationStatus: "VERIFIED",
    };

    if (rawCategory) {
      where.category = { equals: rawCategory, mode: "insensitive" };
    }

    if (rawQ) {
      where.OR = [
        { name: { contains: rawQ, mode: "insensitive" } },
        { description: { contains: rawQ, mode: "insensitive" } },
        { category: { contains: rawQ, mode: "insensitive" } },
        { location: { contains: rawQ, mode: "insensitive" } },
      ];
    }

    const [businesses, categoryRows] = await Promise.all([
      db.business.findMany({
        where,
        orderBy: [{ name: "asc" }],
        take: 100,
        select: {
          id: true,
          name: true,
          description: true,
          category: true,
          location: true,
          website: true,
          _count: {
            select: {
              rewards: {
                where: {
                  isActive: true,
                  OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
                },
              },
            },
          },
          rewards: {
            where: {
              isActive: true,
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
            orderBy: [{ pointsRequired: "asc" }, { createdAt: "asc" }],
            take: 1,
            select: {
              title: true,
              pointsRequired: true,
            },
          },
        },
      }),
      db.business.findMany({
        where: {
          isPublic: true,
          verificationStatus: "VERIFIED",
          category: { not: null },
        },
        distinct: ["category"],
        select: { category: true },
        orderBy: { category: "asc" },
      }),
    ]);

    const categories = categoryRows
      .map((row) => row.category?.trim())
      .filter((c): c is string => Boolean(c));

    res.setHeader("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
    return res.json({
      businesses: businesses.map((b) => ({
        id: b.id,
        name: b.name,
        description: b.description,
        category: b.category,
        location: b.location,
        website: b.website,
        activeRewardsCount: b._count.rewards,
        featuredReward: b.rewards[0] ?? null,
      })),
      categories,
    });
  });

  // Public business profile with active loyalty rewards catalog.
  router.get("/businesses/:businessId", async (req, res) => {
    const businessId =
      typeof req.params.businessId === "string" ? req.params.businessId : "";
    if (!businessId) {
      return res.status(400).json({ error: "Invalid business ID" });
    }

    const business = await db.business.findFirst({
      where: {
        id: businessId,
        isPublic: true,
        verificationStatus: "VERIFIED",
      },
      select: {
        id: true,
        name: true,
        description: true,
        category: true,
        location: true,
        website: true,
        rewards: {
          where: {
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
        },
      },
    });

    if (!business) {
      return res.status(404).json({ error: "Business not found" });
    }

    res.setHeader("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
    return res.json({
      business: {
        id: business.id,
        name: business.name,
        description: business.description,
        category: business.category,
        location: business.location,
        website: business.website,
      },
      rewards: business.rewards,
    });
  });

  return router;
}

export const directoryRouter = createDirectoryRouter();
