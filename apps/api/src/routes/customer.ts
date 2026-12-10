import { Router } from "express";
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

      const { firstName, lastName, email, phone, notes, emailOptIn, smsOptIn } =
        req.body;

      const business = await verifyBusinessOwnership(businessId, req.user!.id);

      if (!business) {
        return res.status(404).json({ error: "Business not found" });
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
          email: email || null,
          phone: phone || null,
          notes: notes || null,
          emailOptIn: nextEmailOptIn,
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

      const { firstName, lastName, email, phone, notes, emailOptIn, smsOptIn } =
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
          emailOptIn: true,
          smsOptIn: true,
          unsubscribedAt: true,
        },
      });

      if (!existingCustomer) {
        return res.status(404).json({ error: "Customer not found" });
      }

      const nextEmailOptIn = emailOptIn ?? false;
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
        },
        data: {
          firstName,
          lastName: lastName || null,
          email: email || null,
          phone: phone || null,
          notes: notes || null,
          emailOptIn: nextEmailOptIn,
          smsOptIn: nextSmsOptIn,
          unsubscribedAt: nextUnsubscribedAt,
        },
      });

      if (result.count === 0) {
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

      const parsedRows = [];
      for (let index = 0; index < rawCustomers.length; index += 1) {
        const result = createCustomerSchema.safeParse(rawCustomers[index]);
        if (!result.success) {
          return res.status(400).json({
            error: `Row ${index + 1}: ${result.error.issues[0]?.message ?? "Invalid customer data"}`,
            details: result.error.issues,
          });
        }
        const row = result.data;
        parsedRows.push({
          ownerId: req.user!.id,
          businessId,
          firstName: row.firstName,
          lastName: row.lastName || null,
          email: row.email || null,
          phone: row.phone || null,
          notes: row.notes || null,
          emailOptIn: row.emailOptIn ?? false,
          smsOptIn: row.smsOptIn ?? false,
          unsubscribedAt: null,
          unsubscribeToken: crypto.randomUUID(),
        });
      }

      const created = await db.customer.createMany({
        data: parsedRows,
      });

      res.status(201).json({ importedCount: created.count });
    },
  );

  return customerRouter;
}

export const customerRouter = createCustomerRouter();
