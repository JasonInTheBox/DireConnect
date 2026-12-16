import { createHash } from "node:crypto";
import type { MessageLog } from "../generated/prisma/client.js";
import { prisma } from "./client.js";

export type CampaignEmailQuotaLimits = {
  perAccount: number;
  perPlatform: number;
  perRecipient: number;
};

export type CampaignEmailReservation =
  | { status: "reserved" | "already-sent"; log: MessageLog }
  | { status: "blocked"; log: MessageLog; reason: string };

type ReserveCampaignEmailInput = {
  ownerId: string;
  businessId: string;
  campaignId: string;
  customerId: string;
  recipient: string;
  now: Date;
  limits: CampaignEmailQuotaLimits;
  attemptId?: string | null;
};

export function hashEmailRecipient(address: string) {
  return createHash("sha256")
    .update(address.trim().toLowerCase())
    .digest("hex");
}

// Reservations intentionally outlive their logs, even after a business is deleted.
export async function reserveCampaignEmailSend({
  ownerId,
  businessId,
  campaignId,
  customerId,
  recipient,
  now,
  limits,
  attemptId,
}: ReserveCampaignEmailInput): Promise<CampaignEmailReservation> {
  const recipientHash = hashEmailRecipient(recipient);
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  return prisma.$transaction(async (tx) => {
    // One platform lock covers all three limits. Avoid returning PostgreSQL void.
    await tx.$queryRaw`
      SELECT 1::int AS acquired
      FROM (SELECT pg_advisory_xact_lock(hashtextextended('direconnect:campaign-email:platform', 0))) AS advisory_lock
    `;
    await tx.emailReservation.deleteMany({
      where: { reservedAt: { lte: cutoff } },
    });

    const existing = await tx.messageLog.findFirst({
      where: { campaignId, customerId, ownerId, businessId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });

    if (existing?.status === "SENT") {
      return { status: "already-sent", log: existing };
    }

    // Count a retried pending delivery just once, even if the window rolled over.
    const pendingLog = existing?.status === "PENDING" ? existing : null;
    const others = pendingLog ? { id: { not: pendingLog.id } } : {};
    const [platformCount, accountCount, recipientCount, suppression] =
      await Promise.all([
        tx.emailReservation.count({ where: others }),
        tx.emailReservation.count({ where: { ...others, ownerId } }),
        tx.emailReservation.count({ where: { ...others, recipientHash } }),
        tx.emailSuppression.findUnique({ where: { recipientHash } }),
      ]);

    const reasons: string[] = [];
    if (suppression) {
      reasons.push("Email delivery to this recipient is suppressed.");
    }
    if (accountCount >= limits.perAccount) {
      reasons.push(
        "This account reached its email sending limit for the last 24 hours.",
      );
    }
    if (platformCount >= limits.perPlatform) {
      reasons.push(
        "DireConnect reached its platform email sending limit for the last 24 hours.",
      );
    }
    if (recipientCount >= limits.perRecipient) {
      reasons.push(
        "This recipient already received a campaign email in the last 24 hours.",
      );
    }

    const reason = reasons.join(" ");
    const data = {
      attemptId,
      recipient,
      status: reason ? ("FAILED" as const) : ("PENDING" as const),
      errorMessage: reason || null,
      sentAt: null,
    };
    const log = pendingLog
      ? await tx.messageLog.update({ where: { id: pendingLog.id }, data })
      : await tx.messageLog.create({
          data: {
            ...data,
            ownerId,
            businessId,
            campaignId,
            customerId,
            channel: "EMAIL",
          },
        });

    if (reason) return { status: "blocked", log, reason };

    const reservation = { ownerId, recipientHash, reservedAt: now };
    await tx.emailReservation.upsert({
      where: { id: log.id },
      create: { id: log.id, ...reservation },
      update: reservation,
    });
    return { status: "reserved", log };
  });
}
