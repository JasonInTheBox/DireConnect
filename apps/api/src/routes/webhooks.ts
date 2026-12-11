import { createHmac, timingSafeEqual } from "node:crypto";
import express, { Router } from "express";
import { prisma } from "@direconnect/db";

const MAX_WEBHOOK_AGE_SECONDS = 5 * 60;

export type ResendWebhookDeps = {
  db?: typeof prisma;
  secret?: string;
  now?: () => Date;
};

/**
 * Verifies a Svix/Resend webhook signature (`svix-id`, `svix-timestamp`, `svix-signature`).
 * Signed content is `${id}.${timestamp}.${rawBody}` with HMAC-SHA256 using the base64-decoded secret.
 */
export function verifyResendWebhookSignature({
  rawBody,
  svixId,
  svixTimestamp,
  svixSignature,
  secret,
  now = new Date(),
}: {
  rawBody: string;
  svixId: string | undefined;
  svixTimestamp: string | undefined;
  svixSignature: string | undefined;
  secret: string;
  now?: Date;
}): boolean {
  if (!svixId || !svixTimestamp || !svixSignature || !secret) {
    return false;
  }

  const timestampSec = Number(svixTimestamp);
  if (!Number.isFinite(timestampSec)) {
    return false;
  }
  const nowSec = Math.floor(now.getTime() / 1000);
  if (Math.abs(nowSec - timestampSec) > MAX_WEBHOOK_AGE_SECONDS) {
    return false;
  }

  const keyBytes = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  if (keyBytes.length === 0) {
    return false;
  }

  const expected = createHmac("sha256", keyBytes)
    .update(`${svixId}.${svixTimestamp}.${rawBody}`, "utf8")
    .digest();

  const signatures = svixSignature.split(/\s+/).filter(Boolean);
  for (const entry of signatures) {
    const [version, value] = entry.split(",");
    if (version !== "v1" || !value) {
      continue;
    }
    const candidate = Buffer.from(value, "base64");
    if (candidate.length === expected.length && timingSafeEqual(candidate, expected)) {
      return true;
    }
  }

  return false;
}

type ResendWebhookEvent = {
  type?: string;
  data?: {
    to?: string[] | string;
    bounce?: { message?: string };
  };
};

function extractRecipients(to: string[] | string | undefined): string[] {
  if (!to) return [];
  const list = Array.isArray(to) ? to : [to];
  return list
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export function createResendWebhookRouter(deps: ResendWebhookDeps = {}) {
  const router = Router();
  const db = deps.db ?? prisma;
  const now = deps.now ?? (() => new Date());

  router.post(
    "/",
    express.raw({ type: "application/json", limit: "100kb" }),
    async (req, res) => {
      const secret = (deps.secret ?? process.env.RESEND_WEBHOOK_SECRET ?? "").trim();
      if (!secret) {
        return res.status(404).json({ error: "Not found" });
      }

      const rawBody = Buffer.isBuffer(req.body)
        ? req.body.toString("utf8")
        : typeof req.body === "string"
          ? req.body
          : "";

      const valid = verifyResendWebhookSignature({
        rawBody,
        svixId: req.header("svix-id"),
        svixTimestamp: req.header("svix-timestamp"),
        svixSignature: req.header("svix-signature"),
        secret,
        now: now(),
      });

      if (!valid) {
        return res.status(401).json({ error: "Invalid webhook signature" });
      }

      let event: ResendWebhookEvent;
      try {
        event = JSON.parse(rawBody) as ResendWebhookEvent;
      } catch {
        return res.status(400).json({ error: "Invalid JSON payload" });
      }

      const recipients = extractRecipients(event.data?.to);
      if (recipients.length === 0) {
        return res.json({ received: true });
      }

      const recentCutoff = new Date(now().getTime() - 7 * 24 * 60 * 60 * 1000);

      if (event.type === "email.bounced") {
        const reason = event.data?.bounce?.message?.trim()
          ? `Email bounced: ${event.data.bounce.message.trim().slice(0, 200)}`
          : "Email bounced";

        for (const recipient of recipients) {
          await db.messageLog.updateMany({
            where: {
              channel: "EMAIL",
              status: "SENT",
              recipient: { equals: recipient, mode: "insensitive" },
              sentAt: { gte: recentCutoff },
            },
            data: {
              status: "FAILED",
              errorMessage: reason,
            },
          });
        }
      } else if (event.type === "email.complained") {
        for (const recipient of recipients) {
          await db.messageLog.updateMany({
            where: {
              channel: "EMAIL",
              status: "SENT",
              recipient: { equals: recipient, mode: "insensitive" },
              sentAt: { gte: recentCutoff },
            },
            data: {
              status: "FAILED",
              errorMessage: "Recipient marked email as spam",
            },
          });

          // Automatically opt out complaining recipients to protect sender reputation.
          await db.customer.updateMany({
            where: {
              email: { equals: recipient, mode: "insensitive" },
              emailOptIn: true,
            },
            data: {
              emailOptIn: false,
              unsubscribedAt: now(),
            },
          });
        }
      }

      return res.json({ received: true });
    },
  );

  return router;
}

export const resendWebhookRouter = createResendWebhookRouter();
