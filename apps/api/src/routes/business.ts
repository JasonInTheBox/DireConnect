import { Router } from "express";
import { prisma } from "@direconnect/db";
import {
  createBusinessSchema,
  updateBusinessSchema,
} from "@direconnect/validation";
import { validate } from "../middleware/validate.js";
import { requireAuth } from "../middleware/requireAuth.js";
import type { AuthenticatedRequest } from "../middleware/requireAuth.js";
import { parsePagination } from "../lib/pagination.js";

function getParam(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function createBusinessRouter(db: typeof prisma = prisma) {
  const businessRouter = Router();

  businessRouter.get(
    "/",
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const pagination = parsePagination(req.query);
      if ("error" in pagination) {
        return res.status(400).json({ error: pagination.error });
      }

      const where = { ownerId: req.user!.id };

      if (pagination.paginated) {
        const [businesses, total] = await Promise.all([
          db.business.findMany({
            where,
            orderBy: { createdAt: "desc" },
            skip: pagination.skip,
            take: pagination.take,
          }),
          db.business.count({ where }),
        ]);
        res.setHeader("X-Total-Count", String(total));
        return res.json(businesses);
      }

      const businesses = await db.business.findMany({
        where,
        orderBy: {
          createdAt: "desc",
        },
      });

      res.json(businesses);
    },
  );

  businessRouter.post(
    "/",
    requireAuth,
    validate(createBusinessSchema),
    async (req: AuthenticatedRequest, res) => {
      const { name, description, category, location, isPublic, email, phone, website } = req.body;

      const business = await db.business.create({
        data: {
          ownerId: req.user!.id,
          name,
          description: description || null,
          category: category || null,
          location: location || null,
          ...(typeof isPublic === "boolean" ? { isPublic } : {}),
          email: email || null,
          phone: phone || null,
          website: website || null,
        },
      });

      res.status(201).json(business);
    },
  );

  businessRouter.get(
    "/:businessId/dashboard",
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      const business = await db.business.findUnique({
        where: {
          id_ownerId: {
            id: businessId,
            ownerId: req.user!.id,
          },
        },
      });

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const [
        totalCustomers,
        emailOptedInCustomers,
        smsOptedInCustomers,
        unsubscribedCustomers,
        campaignsByStatus,
        messagesByStatus,
        recentCampaigns,
      ] = await Promise.all([
        db.customer.count({
          where: {
            businessId,
            ownerId: req.user!.id,
          },
        }),

        db.customer.count({
          where: {
            businessId,
            ownerId: req.user!.id,
            emailOptIn: true,
            unsubscribedAt: null,
          },
        }),

        db.customer.count({
          where: {
            businessId,
            ownerId: req.user!.id,
            smsOptIn: true,
            unsubscribedAt: null,
          },
        }),

        db.customer.count({
          where: {
            businessId,
            ownerId: req.user!.id,
            unsubscribedAt: {
              not: null,
            },
          },
        }),

        db.campaign.groupBy({
          by: ["status"],
          where: {
            businessId,
            ownerId: req.user!.id,
          },
          _count: { _all: true },
        }),

        db.messageLog.groupBy({
          by: ["status"],
          where: {
            businessId,
            ownerId: req.user!.id,
          },
          _count: { _all: true },
        }),

        db.campaign.findMany({
          where: {
            businessId,
            ownerId: req.user!.id,
          },
          orderBy: {
            createdAt: "desc",
          },
          take: 5,
          select: {
            id: true,
            title: true,
            channel: true,
            targetAudience: true,
            status: true,
            createdAt: true,
          },
        }),
      ]);

      const campaignCount = (status: "DRAFT" | "QUEUED" | "SENT" | "FAILED") =>
        campaignsByStatus.find((row) => row.status === status)?._count._all ?? 0;
      const draftCampaigns = campaignCount("DRAFT");
      const queuedCampaigns = campaignCount("QUEUED");
      const sentCampaigns = campaignCount("SENT");
      const failedCampaigns = campaignCount("FAILED");
      const totalCampaigns =
        draftCampaigns + queuedCampaigns + sentCampaigns + failedCampaigns;

      const messageCount = (status: "SENT" | "FAILED" | "PENDING") =>
        messagesByStatus.find((row) => row.status === status)?._count._all ?? 0;
      const sentMessages = messageCount("SENT");
      const failedMessages = messageCount("FAILED");
      const pendingMessages = messageCount("PENDING");
      const totalMessageLogs = sentMessages + failedMessages + pendingMessages;

      const messageSuccessRate =
        sentMessages + failedMessages > 0
          ? Math.round((sentMessages / (sentMessages + failedMessages)) * 100)
          : null;

      res.json({
        business: {
          id: business.id,
          name: business.name,
          description: business.description,
          email: business.email,
          phone: business.phone,
          website: business.website,
        },
        summary: {
          customers: {
            total: totalCustomers,
            emailOptedIn: emailOptedInCustomers,
            smsOptedIn: smsOptedInCustomers,
            unsubscribed: unsubscribedCustomers,
          },
          campaigns: {
            total: totalCampaigns,
            draft: draftCampaigns,
            queued: queuedCampaigns,
            sent: sentCampaigns,
            failed: failedCampaigns,
          },
          messages: {
            totalLogs: totalMessageLogs,
            sent: sentMessages,
            failed: failedMessages,
            pending: pendingMessages,
            successRate: messageSuccessRate,
          },
        },
        recentCampaigns,
      });
    },
  );

  businessRouter.get(
    "/:businessId",
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      const business = await db.business.findUnique({
        where: {
          id_ownerId: {
            id: businessId,
            ownerId: req.user!.id,
          },
        },
      });

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      res.json(business);
    },
  );

  businessRouter.put(
    "/:businessId",
    requireAuth,
    validate(updateBusinessSchema),
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }
      const { name, description, category, location, isPublic, email, phone, website } = req.body;

      const result = await db.business.updateMany({
        where: {
          id: businessId,
          ownerId: req.user!.id,
        },
        data: {
          name,
          description: description || null,
          category: category || null,
          location: location || null,
          ...(typeof isPublic === "boolean" ? { isPublic } : {}),
          email: email || null,
          phone: phone || null,
          website: website || null,
        },
      });

      if (result.count === 0) {
        return res.status(404).json({ error: "Business not found" });
      }

      const updatedBusiness = await db.business.findUnique({
        where: {
          id_ownerId: {
            id: businessId,
            ownerId: req.user!.id,
          },
        },
      });

      res.json(updatedBusiness);
    },
  );

  businessRouter.delete(
    "/:businessId",
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      const result = await db.business.deleteMany({
        where: {
          id: businessId,
          ownerId: req.user!.id,
        },
      });

      if (result.count === 0) {
        return res.status(404).json({ error: "Business not found" });
      }

      res.status(204).send();
    },
  );

  return businessRouter;
}

export const businessRouter = createBusinessRouter();
