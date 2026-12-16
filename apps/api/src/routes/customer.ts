import { Router, type ErrorRequestHandler } from "express";
import { prisma } from "@direconnect/db";
import { createCustomerSchema } from "@direconnect/validation";
import { validate } from "../middleware/validate.js";
import { requireAuth } from "../middleware/requireAuth.js";
import crypto from "crypto";
import type { AuthenticatedRequest } from "../middleware/requireAuth.js";
import { parsePagination } from "../lib/pagination.js";

// The unsubscribe token is a secret link for the customer; the owner never needs it.
const PRIVATE_FIELDS = { unsubscribeToken: true } as const;

function getParam(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

// A concurrent enrollment can win after the duplicate check.
const handleCustomerConflict: ErrorRequestHandler = (error, _req, res, next) => {
  if (error?.code === "P2002") {
    return res.status(409).json({ error: "A customer with this email already exists." });
  }
  next(error);
};

export function createCustomerRouter(
  db: typeof prisma = prisma,
  authMiddleware = requireAuth,
) {
  const customerRouter = Router({ mergeParams: true });

  async function verifyBusinessOwnership(businessId: string, ownerId: string) {
    return db.business.findUnique({
      where: {
        id_ownerId: {
          id: businessId,
          ownerId,
        },
      },
    });
  }

  customerRouter.get(
    "/",
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      const pagination = parsePagination(req.query);
      if ("error" in pagination) {
        return res.status(400).json({ error: pagination.error });
      }

      const business = await verifyBusinessOwnership(businessId, req.user!.id);

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const where = {
        businessId,
        ownerId: req.user!.id,
      };

      if (pagination.paginated) {
        const [customers, total] = await Promise.all([
          db.customer.findMany({
            omit: PRIVATE_FIELDS,
            where,
            orderBy: { createdAt: "desc" },
            skip: pagination.skip,
            take: pagination.take,
          }),
          db.customer.count({ where }),
        ]);
        res.setHeader("X-Total-Count", String(total));
        return res.json(customers);
      }

      const customers = await db.customer.findMany({
        omit: PRIVATE_FIELDS,
        where,
        orderBy: {
          createdAt: "desc",
        },
      });

      res.json(customers);
    },
  );

  customerRouter.post(
    "/",
    authMiddleware,
    validate(createCustomerSchema),
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      const { firstName, lastName, email, phone, notes, tags, emailOptIn, smsOptIn } =
        req.body;

      const business = await verifyBusinessOwnership(businessId, req.user!.id);

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      if (email) {
        const duplicate = await db.customer.findFirst({
          where: {
            businessId,
            ownerId: req.user!.id,
            email: email.toLowerCase(),
          },
          select: { id: true },
        });
        if (duplicate) {
          return res.status(409).json({
            error: "A customer with this email address already exists in this business.",
            details: [
              {
                path: ["email"],
                message: "A customer with this email address already exists.",
              },
            ],
          });
        }
      }

      // Consent must be an explicit choice; never infer marketing consent.
      const nextEmailOptIn = emailOptIn ?? false;
      const nextSmsOptIn = smsOptIn ?? false;

      const customer = await db.customer.create({
        data: {
          ownerId: req.user!.id,
          businessId,
          firstName,
          lastName: lastName || null,
          email: email?.toLowerCase() || null,
          phone: phone || null,
          notes: notes || null,
          tags: tags ?? [],
          emailOptIn: nextEmailOptIn,
          consentOrigin: "owner",
          smsOptIn: nextSmsOptIn,
          unsubscribedAt: null,
          unsubscribeToken: crypto.randomUUID(),
        },
        omit: PRIVATE_FIELDS,
      });

      res.status(201).json(customer);
    },
  );

  customerRouter.put(
    "/:customerId",
    authMiddleware,
    validate(createCustomerSchema),
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);
      const customerId = getParam(req.params.customerId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      if (!customerId) {
        return res.status(400).json({ error: "Invalid customer ID" });
      }

      const { firstName, lastName, email, phone, notes, tags, emailOptIn, smsOptIn } =
        req.body;

      const business = await verifyBusinessOwnership(businessId, req.user!.id);

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const existingCustomer = await db.customer.findFirst({
        where: {
          id: customerId,
          businessId,
          ownerId: req.user!.id,
        },
        select: {
          id: true,
          userId: true,
          email: true,
          emailOptIn: true,
          smsOptIn: true,
          unsubscribedAt: true,
        },
      });

      if (!existingCustomer) {
        return res.status(404).json({ error: "Customer not found" });
      }

      if (email) {
        const duplicate = await db.customer.findFirst({
          where: {
            id: { not: customerId },
            businessId,
            ownerId: req.user!.id,
            email: email.toLowerCase(),
          },
          select: { id: true },
        });
        if (duplicate) {
          return res.status(409).json({
            error: "A customer with this email address already exists in this business.",
            details: [
              {
                path: ["email"],
                message: "A customer with this email address already exists.",
              },
            ],
          });
        }
      }

      const emailChanged = (existingCustomer.email?.trim().toLowerCase() || null)
        !== (email?.toLowerCase() || null);
      if (emailChanged && existingCustomer.userId) {
        return res.status(409).json({
          error: "This email belongs to a linked account. Create a separate customer for a different address.",
        });
      }

      const nextEmailOptIn = emailChanged ? false : emailOptIn ?? false;
      const nextSmsOptIn = smsOptIn ?? false;
      const isSubscribedToAnyChannel = nextEmailOptIn || nextSmsOptIn;
      const wasSubscribedToAnyChannel =
        existingCustomer.emailOptIn || existingCustomer.smsOptIn;
      const nextUnsubscribedAt = isSubscribedToAnyChannel
        ? null
        : existingCustomer.unsubscribedAt ??
          (wasSubscribedToAnyChannel ? new Date() : null);

      const result = await db.customer.updateMany({
        where: {
          id: customerId,
          businessId,
          ownerId: req.user!.id,
          email: existingCustomer.email,
          // Check again at write time in case a portal link or loyalty event
          // was created while the owner was editing the address.
          ...(emailChanged ? {
            userId: null,
            pointTransactions: { none: {} },
            redemptions: { none: {} },
          } : {}),
        },
        data: {
          ...(emailChanged ? { unsubscribeToken: crypto.randomUUID() } : {}),
          firstName,
          lastName: lastName || null,
          email: email?.toLowerCase() || null,
          phone: phone || null,
          notes: notes || null,
          ...(tags !== undefined ? { tags } : {}),
          emailOptIn: nextEmailOptIn,
          ...(emailChanged || nextEmailOptIn !== existingCustomer.emailOptIn
            ? { consentOrigin: "owner" }
            : {}),
          smsOptIn: nextSmsOptIn,
          unsubscribedAt: nextUnsubscribedAt,
        },
      });

      if (result.count === 0) {
        if (emailChanged) {
          return res.status(409).json({
            error: "The record changed or has loyalty history. Reload it or create a separate customer.",
          });
        }
        return res.status(404).json({ error: "Customer not found" });
      }

      const updatedCustomer = await db.customer.findFirst({
        omit: PRIVATE_FIELDS,
        where: {
          id: customerId,
          businessId,
          ownerId: req.user!.id,
        },
      });

      res.json(updatedCustomer);
    },
  );

  customerRouter.delete(
    "/:customerId",
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);
      const customerId = getParam(req.params.customerId);

      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      if (!customerId) {
        return res.status(400).json({ error: "Invalid customer ID" });
      }

      const business = await verifyBusinessOwnership(businessId, req.user!.id);

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const result = await db.customer.deleteMany({
        where: {
          id: customerId,
          businessId,
          ownerId: req.user!.id,
        },
      });

      if (result.count === 0) {
        return res.status(404).json({ error: "Customer not found" });
      }

      res.status(204).send();
    },
  );

  customerRouter.post(
    "/bulk-delete",
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);
      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      const rawIds = req.body?.ids;
      if (
        !Array.isArray(rawIds) ||
        rawIds.length === 0 ||
        rawIds.length > 500 ||
        !rawIds.every((id) => typeof id === "string" && id.trim().length > 0)
      ) {
        return res.status(400).json({
          error: "Provide between 1 and 500 valid customer IDs.",
        });
      }

      const business = await verifyBusinessOwnership(businessId, req.user!.id);
      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const result = await db.customer.deleteMany({
        where: {
          id: { in: rawIds },
          businessId,
          ownerId: req.user!.id,
        },
      });

      res.json({ deletedCount: result.count });
    },
  );

  customerRouter.post(
    "/import",
    authMiddleware,
    async (req: AuthenticatedRequest, res) => {
      const businessId = getParam(req.params.businessId);
      if (!businessId) {
        return res.status(400).json({ error: "Invalid business ID" });
      }

      const rawCustomers = req.body?.customers;
      if (
        !Array.isArray(rawCustomers) ||
        rawCustomers.length === 0 ||
        rawCustomers.length > 500
      ) {
        return res.status(400).json({
          error: "Provide between 1 and 500 customers to import.",
        });
      }

      const business = await verifyBusinessOwnership(businessId, req.user!.id);
      if (!business) {
        return res.status(404).json({ error: "Business not found" });
      }

      const existingWithEmail = await db.customer.findMany({
        where: {
          businessId,
          ownerId: req.user!.id,
          email: { not: null },
        },
        select: { email: true },
      });
      const seenEmails = new Set(
        existingWithEmail
          .map((row) => row.email?.trim().toLowerCase())
          .filter((value): value is string => Boolean(value)),
      );

      const parsedRows = [];
      let skippedDuplicates = 0;
      for (let index = 0; index < rawCustomers.length; index += 1) {
        const result = createCustomerSchema.safeParse(rawCustomers[index]);
        if (!result.success) {
          return res.status(400).json({
            error: `Row ${index + 1}: ${result.error.issues[0]?.message ?? "Invalid customer data"}`,
            details: result.error.issues,
          });
        }
        const row = result.data;
        const normalizedEmail = row.email?.trim().toLowerCase() || null;
        if (normalizedEmail) {
          if (seenEmails.has(normalizedEmail)) {
            skippedDuplicates += 1;
            continue;
          }
          seenEmails.add(normalizedEmail);
        }
        parsedRows.push({
          ownerId: req.user!.id,
          businessId,
          firstName: row.firstName,
          lastName: row.lastName || null,
          email: normalizedEmail,
          consentOrigin: "import",
          phone: row.phone || null,
          notes: row.notes || null,
          tags: row.tags ?? [],
          emailOptIn: row.emailOptIn ?? false,
          smsOptIn: row.smsOptIn ?? false,
          unsubscribedAt: null,
          unsubscribeToken: crypto.randomUUID(),
        });
      }

      if (parsedRows.length === 0) {
        return res.status(201).json({ importedCount: 0, skippedDuplicates });
      }

      const created = await db.customer.createMany({
        data: parsedRows,
        skipDuplicates: true,
      });

      res.status(201).json({
        importedCount: created.count,
        skippedDuplicates: skippedDuplicates + parsedRows.length - created.count,
      });
    },
  );

  customerRouter.use(handleCustomerConflict);
  return customerRouter;
}

export const customerRouter = createCustomerRouter();
