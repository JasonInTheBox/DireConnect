import { createHmac, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Provide a disposable, empty PostgreSQL database after applying the Prisma schema.
const url = process.env.QUOTA_TEST_DATABASE_URL;
describe.runIf(url)("campaign email quota in PostgreSQL", () => {
  let db: typeof import("../src/index.js");
  const owners: string[] = [];
  const hashes: string[] = [];
  const now = new Date();
  const limits = { perAccount: 10, perRecipient: 10, perPlatform: 10 };

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", url);
    db = await import("../src/index.js");
    expect(await db.prisma.emailReservation.count()).toBe(0);
  });

  afterEach(async () => {
    const ownerId = { in: owners };
    await db.prisma.business.deleteMany({ where: { ownerId } });
    await db.prisma.emailReservation.deleteMany({ where: { ownerId } });
    await db.prisma.emailSuppression.deleteMany({ where: { recipientHash: { in: hashes } } });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db.prisma.$disconnect();
  });

  async function delivery(ownerId = randomUUID(), recipient = randomUUID() + "@example.com") {
    owners.push(ownerId);
    const business = await db.prisma.business.create({ data: { ownerId, name: "Test" } });
    const businessId = business.id;
    const campaign = await db.prisma.campaign.create({
      data: { ownerId, businessId, title: "Test", message: "Test", channel: "EMAIL" },
    });
    return {
      ownerId,
      businessId,
      campaignId: campaign.id,
      customerId: randomUUID(),
      recipient,
      now,
      limits,
    };
  }

  it.each(["perAccount", "perPlatform", "perRecipient"])(
    "enforces %s through races and cascading deletion until 24 hours",
    async (limit) => {
      const first = await delivery();
      const second = await delivery(
        limit === "perAccount" ? first.ownerId : undefined,
        limit === "perRecipient" ? first.recipient.toUpperCase() : undefined,
      );
      const cap = { ...limits, [limit]: 1 };
      const inputs = [first, second];
      const results = await Promise.all(
        inputs.map((input) => db.reserveCampaignEmailSend({ ...input, limits: cap })),
      );
      expect(results.map((result) => result.status).sort()).toEqual(["blocked", "reserved"]);
      const winner = results.findIndex((result) => result.status === "reserved");
      const retry = await db.reserveCampaignEmailSend({ ...inputs[winner], limits: cap });
      expect(retry.log.id).toBe(results[winner].log.id);
      expect(retry.status).toBe("reserved");
      await db.prisma.business.delete({ where: { id: inputs[winner].businessId } });
      expect(await db.prisma.messageLog.findUnique({ where: { id: retry.log.id } })).toBeNull();

      const expiry = now.getTime() + 86_400_000;
      const reserveAt = (time: number) =>
        db.reserveCampaignEmailSend({
          ...inputs[1 - winner],
          limits: cap,
          now: new Date(time),
        });
      expect((await reserveAt(expiry - 1)).status).toBe("blocked");
      expect((await reserveAt(expiry)).status).toBe("reserved");
      expect(await db.prisma.emailReservation.count()).toBe(1);
    },
  );

  it("applies a signed complaint exactly once and blocks future mail across businesses", async () => {
    const { createResendWebhookRouter } = await import("../../../apps/api/src/routes/webhooks.js");
    const { default: express } = await import("express");
    const { default: request } = await import("supertest");
    const first = await delivery();
    const second = await delivery(undefined, first.recipient);
    const recipientHash = db.hashEmailRecipient(first.recipient);
    hashes.push(recipientHash);
    const logs = await Promise.all(
      [first, second].map(async (input) => {
        const { customerId, ownerId, businessId, campaignId, recipient } = input;
        await db.prisma.customer.create({
          data: {
            id: customerId,
            ownerId,
            businessId,
            firstName: "Test",
            email: recipient,
            emailOptIn: true,
          },
        });
        return db.prisma.messageLog.create({
          data: {
            ownerId,
            businessId,
            campaignId,
            customerId,
            recipient,
            channel: "EMAIL",
            status: "SENT",
            sentAt: now,
            providerMessageId: randomUUID(),
          },
        });
      }),
    );

    const key = Buffer.from(randomUUID());
    const app = express().use(
      createResendWebhookRouter({
        db: db.prisma,
        secret: "whsec_" + key.toString("base64"),
        now: () => now,
      }),
    );
    const timestamp = Math.floor(now.getTime() / 1000);
    async function complain(email_id: string) {
      const body = JSON.stringify({
        type: "email.complained",
        data: { email_id, to: [first.recipient] },
      });
      const signature = createHmac("sha256", key)
        .update(`event.${timestamp}.${body}`)
        .digest("base64");
      await request(app)
        .post("/")
        .set({
          "Content-Type": "application/json",
          "svix-id": "event",
          "svix-timestamp": String(timestamp),
          "svix-signature": "v1," + signature,
        })
        .send(body)
        .expect(200);
    }

    await complain(randomUUID());
    expect(await db.prisma.emailSuppression.count({ where: { recipientHash } })).toBe(0);
    await complain(logs[0].providerMessageId!);
    await complain(logs[0].providerMessageId!);
    expect(await db.prisma.emailSuppression.count({ where: { recipientHash } })).toBe(1);
    for (const log of logs) {
      const saved = await db.prisma.messageLog.findUniqueOrThrow({ where: { id: log.id } });
      expect(saved.status).toBe(log === logs[0] ? "FAILED" : "SENT");
    }
    expect(
      await db.prisma.customer.count({ where: { email: first.recipient, emailOptIn: true } }),
    ).toBe(2);
    const future = await delivery(undefined, " " + first.recipient.toUpperCase() + " ");
    const result = await db.reserveCampaignEmailSend(future);
    expect(result.status).toBe("blocked");
    expect(await db.prisma.emailReservation.count()).toBe(0);
  });
});
