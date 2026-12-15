import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "@direconnect/db";

const publicSubscribeSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your first name.").max(100),
  lastName: z.string().trim().max(100).optional().or(z.literal("")),
  email: z.string().trim().email("Enter a valid email address.").max(254),
  emailOptIn: z.literal(true, {
    message: "Check the box to confirm you want promotional emails.",
  }),
});

export function createPublicSubscribeRouter(db: typeof prisma = prisma) {
  const router = Router();

  router.get("/:businessId/subscribe", async (req, res) => {
    const businessId = typeof req.params.businessId === "string" ? req.params.businessId : "";
    if (!businessId) {
      return res.status(400).json({ error: "Invalid business ID" });
    }

    const business = await db.business.findUnique({
      where: { id: businessId },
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

  router.post("/:businessId/subscribe", async (req, res) => {
    const businessId = typeof req.params.businessId === "string" ? req.params.businessId : "";
    if (!businessId) {
      return res.status(400).json({ error: "Invalid business ID" });
    }

    const parsed = publicSubscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid request body",
        details: parsed.error.issues,
      });
    }

    const business = await db.business.findUnique({
      where: { id: businessId },
      select: {
        id: true,
        ownerId: true,
        name: true,
      },
    });

    if (!business) {
      return res.status(404).json({ error: "Business not found" });
    }

    const { firstName, lastName, email } = parsed.data;

    const existing = await db.customer.findFirst({
      where: {
        businessId: business.id,
        ownerId: business.ownerId,
        email: { equals: email, mode: "insensitive" },
      },
      select: { id: true, tags: true },
    });

    if (existing) {
      const existingTags = existing.tags ?? [];
      const hasWebTag = existingTags.some((t) => t.toLowerCase() === "web signup");
      await db.customer.update({
        where: { id: existing.id },
        data: {
          firstName,
          ...(lastName ? { lastName } : {}),
          emailOptIn: true,
          unsubscribedAt: null,
          ...(hasWebTag ? {} : { tags: [...existingTags, "Web signup"] }),
        },
      });

      return res.status(200).json({
        subscribed: true,
        updated: true,
        businessName: business.name,
      });
    }

    const created = await db.customer.create({
      data: {
        ownerId: business.ownerId,
        businessId: business.id,
        firstName,
        lastName: lastName || null,
        email,
        emailOptIn: true,
        smsOptIn: false,
        unsubscribedAt: null,
        unsubscribeToken: crypto.randomUUID(),
        tags: ["Web signup"],
      },
      select: { id: true },
    });

    const displayName = [firstName, lastName].filter(Boolean).join(" ");
    await db.businessNotification.create({
      data: {
        ownerId: business.ownerId,
        businessId: business.id,
        customerId: created.id,
        type: "CUSTOMER_ENROLLED",
        message: `${displayName} (${email}) signed up for ${business.name}.`,
      },
    });

    return res.status(201).json({
      subscribed: true,
      updated: false,
      businessName: business.name,
    });
  });

  return router;
}

export const publicSubscribeRouter = createPublicSubscribeRouter();
