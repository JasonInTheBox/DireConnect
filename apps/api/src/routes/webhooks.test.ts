import { createHmac } from "node:crypto";
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createResendWebhookRouter } from "./webhooks.ts";

const SECRET_RAW = Buffer.from("test-resend-webhook-secret-key").toString("base64");
const SECRET = `whsec_${SECRET_RAW}`;
const FIXED_NOW = new Date("2026-06-01T12:00:00.000Z");

const mocks = {
  messageLogUpdateMany: vi.fn(),
  customerUpdateMany: vi.fn(),
};

function sign(rawBody: string, id = "msg_1", timestamp = String(Math.floor(FIXED_NOW.getTime() / 1000))) {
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
        messageLog: { updateMany: mocks.messageLogUpdateMany },
        customer: { updateMany: mocks.customerUpdateMany },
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

  it("marks recent SENT logs as FAILED on email.bounced", async () => {
    const body = JSON.stringify({
      type: "email.bounced",
      data: { to: ["Alice@Example.com"], bounce: { message: "Mailbox full" } },
    });
    const res = await request(createTestApp())
      .post("/api/webhooks/resend")
      .set("Content-Type", "application/json")
      .set(sign(body))
      .send(body);

    expect(res.status).toBe(200);
    expect(mocks.messageLogUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          channel: "EMAIL",
          status: "SENT",
          recipient: { equals: "alice@example.com", mode: "insensitive" },
        }),
        data: { status: "FAILED", errorMessage: "Email bounced: Mailbox full" },
      }),
    );
    expect(mocks.customerUpdateMany).not.toHaveBeenCalled();
  });

  it("marks logs FAILED and unsubscribes customer on email.complained", async () => {
    const body = JSON.stringify({
      type: "email.complained",
      data: { to: ["bob@example.com"] },
    });
    const res = await request(createTestApp())
      .post("/api/webhooks/resend")
      .set("Content-Type", "application/json")
      .set(sign(body))
      .send(body);

    expect(res.status).toBe(200);
    expect(mocks.messageLogUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: "FAILED", errorMessage: "Recipient marked email as spam" },
      }),
    );
    expect(mocks.customerUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: { equals: "bob@example.com", mode: "insensitive" }, emailOptIn: true },
        data: { emailOptIn: false, unsubscribedAt: FIXED_NOW },
      }),
    );
  });
});
