import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createUnsubscribeRouter } from "./unsubscribe.ts";

const mocks = { findUnique: vi.fn(), updateMany: vi.fn() };

function createTestApp() {
  const app = express();
  app.use(
    "/api/unsubscribe",
    createUnsubscribeRouter({ customer: { findUnique: mocks.findUnique, updateMany: mocks.updateMany } } as any),
  );
  return app;
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("unsubscribe", () => {
  it("shows a confirm page with the escaped business name on GET without unsubscribing", async () => {
    mocks.findUnique.mockResolvedValue({
      id: "customer-1",
      emailOptIn: true,
      smsOptIn: false,
      unsubscribedAt: null,
      business: { name: "Acme & Sons <Bakery>" },
    });

    const res = await request(createTestApp()).get("/api/unsubscribe/token-1");

    expect(res.status).toBe(200);
    expect(res.text).toContain("Acme &amp; Sons &lt;Bakery&gt;");
    expect(res.text).toContain('<form method="post">');
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("tells already-unsubscribed recipients they are already unsubscribed on GET", async () => {
    mocks.findUnique.mockResolvedValue({
      id: "customer-1",
      emailOptIn: false,
      smsOptIn: false,
      unsubscribedAt: new Date("2026-01-01T00:00:00.000Z"),
      business: { name: "Acme Bakery" },
    });

    const res = await request(createTestApp()).get("/api/unsubscribe/token-1");

    expect(res.status).toBe(200);
    expect(res.text).toContain("You are already unsubscribed");
    expect(res.text).toContain("Acme Bakery");
    expect(res.text).not.toContain('<form method="post">');
  });

  it("answers 404 on GET for an unknown token", async () => {
    mocks.findUnique.mockResolvedValue(null);

    const res = await request(createTestApp()).get("/api/unsubscribe/nope");

    expect(res.status).toBe(404);
  });

  it("unsubscribes on POST, including one-click requests from the inbox", async () => {
    mocks.findUnique.mockResolvedValue({
      id: "customer-1",
      unsubscribedAt: null,
      business: { name: "Acme Bakery" },
    });
    mocks.updateMany.mockResolvedValue({ count: 1 });

    const res = await request(createTestApp())
      .post("/api/unsubscribe/token-1")
      .type("form")
      .send("List-Unsubscribe=One-Click");

    expect(res.status).toBe(200);
    expect(res.text).toContain("Acme Bakery");
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { unsubscribeToken: "token-1" },
      data: { emailOptIn: false, consentOrigin: "unsubscribe", smsOptIn: false, unsubscribedAt: expect.any(Date) },
    });
  });

  it("answers 404 on POST for an unknown token", async () => {
    mocks.findUnique.mockResolvedValue(null);

    const res = await request(createTestApp()).post("/api/unsubscribe/nope");

    expect(res.status).toBe(404);
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
});
