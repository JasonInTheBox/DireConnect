import { Router } from "express";
import { prisma } from "@direconnect/db";

export function createPublicSubscribeRouter(db: typeof prisma = prisma) {
  const router = Router();

  router.get("/:businessId/subscribe", async (req, res) => {
    const businessId = typeof req.params.businessId === "string" ? req.params.businessId : "";
    if (!businessId) {
      return res.status(400).json({ error: "Invalid business ID" });
    }

    const business = await db.business.findUnique({
      where: { id: businessId, isPublic: true, verificationStatus: "VERIFIED" },
      select: {
        id: true,
        name: true,
        description: true,
      },
    });

    if (!business) {
      return res.status(404).json({ error: "Business not found" });
    }

    return res.json(business);
  });

  // Older signup forms get the same answer for every address. Only the
  // verified customer portal can enroll or update a subscription.
  router.post("/:businessId/subscribe", (_req, res) => {
    return res.status(202).json({ verificationRequired: true });
  });

  return router;
}

export const publicSubscribeRouter = createPublicSubscribeRouter();
