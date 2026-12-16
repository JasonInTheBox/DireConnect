import { createHash, createHmac } from "node:crypto";
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createResendWebhookRouter } from "./webhooks.ts";

const SECRET_RAW = Buffer.from("test-resend-webhook-secret-key").toString("base64");
const SECRET = `whsec_${SECRET_RAW}`;
const FIXED_NOW = new Date("2026-06-01T12:00:00.000Z");

const mocks = {
  messageLogUpdateMany: vi.fn(),
  messageLogFindUnique: vi.fn(),
  suppressionCreate: vi.fn(),
};

const tx = {
  messageLog: { findUnique: mocks.messageLogFindUnique, updateMany: mocks.messageLogUpdateMany },
  emailSuppression: { createMany: mocks.suppressionCreate },
};

function sign(
  rawBody: string,
  id = "msg_1",
  timestamp = String(Math.floor(FIXED_NOW.getTime() / 1000)),
) {
  const digest = createHmac("sha256", Buffer.from(SECRET_RAW, "base64"))
    .update(`${id}.${timestamp}.${rawBody}`, "utf8")
    .digest("base64");
  return {
    "svix-id": id,
    "svix-timestamp": timestamp,
    "svix-signature": `v1,${digest}`,
  };
}

function createTestApp(secret: string | undefined = SECRET) {
  const app = express();
  app.use(
    "/api/webhooks/resend",
    createResendWebhookRouter({
      db: {
        $transaction: (run: (client: typeof tx) => Promise<void>) => run(tx),
      } as any,
      secret,
      now: () => FIXED_NOW,
    }),
  );
  return app;
}

describe("Resend delivery webhooks", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns 404 when webhook secret is not configured", async () => {
    const res = await request(createTestApp(""))
      .post("/api/webhooks/resend")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ type: "email.bounced" }));

    expect(res.status).toBe(404);
  });

  it("rejects requests with an invalid signature", async () => {
    const body = JSON.stringify({ type: "email.bounced", data: { to: ["alice@example.com"] } });
    const res = await request(createTestApp())
      .post("/api/webhooks/resend")
      .set("Content-Type", "application/json")
      .set("svix-id", "msg_1")
      .set("svix-timestamp", String(Math.floor(FIXED_NOW.getTime() / 1000)))
      .set("svix-signature", "v1,invalid-signature")
      .send(body);

    expect(res.status).toBe(401);
    expect(mocks.messageLogUpdateMany).not.toHaveBeenCalled();
  });

  async function postEvent(type: string, email_id?: string) {
    const body = JSON.stringify({
      type,
      data: { email_id, to: ["other@example.com"], bounce: { message: "Mailbox full" } },
    });
    return request(createTestApp())
      .post("/api/webhooks/resend")
      .set("Content-Type", "application/json")
      .set(sign(body))
      .send(body)
      .expect(200);
  }

  it("updates only the provider delivery, even when businesses share an address", async () => {
    const deliveries = [
      { id: "a", providerMessageId: "first", businessId: "one", recipient: "alice@example.com" },
      { id: "b", providerMessageId: "second", businessId: "two", recipient: "alice@example.com" },
    ];
    mocks.messageLogFindUnique.mockImplementation(({ where }) =>
      deliveries.find((row) => row.providerMessageId === where.providerMessageId),
    );
    await postEvent("email.bounced", "second");
    expect(mocks.messageLogUpdateMany).toHaveBeenCalledExactlyOnceWith({
      where: { id: "b", status: "SENT" },
      data: { status: "FAILED", errorMessage: "Email bounced: Mailbox full" },
    });
    expect(mocks.suppressionCreate).not.toHaveBeenCalled();
  });

  it("suppresses only the logged recipient on repeated complaints without changing consent", async () => {
    mocks.messageLogFindUnique.mockResolvedValue({ id: "a", recipient: " Alice@Example.com " });
    await postEvent("email.complained", "first");
    await postEvent("email.complained", "first");
    expect(mocks.suppressionCreate).toHaveBeenCalledTimes(2);
    expect(mocks.suppressionCreate).toHaveBeenCalledWith({
      data: [{ recipientHash: createHash("sha256").update("alice@example.com").digest("hex") }],
      skipDuplicates: true,
    });
    expect(mocks.messageLogUpdateMany).toHaveBeenCalledWith({
      where: { id: "a", status: "SENT" },
      data: { status: "FAILED", errorMessage: "Recipient marked email as spam" },
    });
  });

  it.each([undefined, "unknown"])("ignores unmatched complaints (%s)", async (id) => {
    mocks.messageLogFindUnique.mockResolvedValue(null);
    await postEvent("email.complained", id);
    expect(mocks.messageLogUpdateMany).not.toHaveBeenCalled();
    expect(mocks.suppressionCreate).not.toHaveBeenCalled();
  });
});
