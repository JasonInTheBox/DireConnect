import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPublicSubscribeRouter } from "./publicSubscribe.ts";

const mocks = {
  businessFindUnique: vi.fn(),
  customerFindFirst: vi.fn(),
  customerCreate: vi.fn(),
  customerUpdate: vi.fn(),
  notificationCreate: vi.fn(),
};

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use(
    "/api/public/businesses",
    createPublicSubscribeRouter({
      business: { findUnique: mocks.businessFindUnique },
      customer: {
        findFirst: mocks.customerFindFirst,
        create: mocks.customerCreate,
        update: mocks.customerUpdate,
      },
      businessNotification: {
        create: mocks.notificationCreate,
      },
    } as any),
  );
  return app;
}

describe("public subscribe routes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("GET /:businessId/subscribe returns public business info only", async () => {
    mocks.businessFindUnique.mockResolvedValue({
      id: "b1",
      name: "Corner Bakery",
      description: "Fresh bread daily",
    });

    const res = await request(createTestApp()).get("/api/public/businesses/b1/subscribe");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: "b1",
      name: "Corner Bakery",
      description: "Fresh bread daily",
    });
  });

  it("requires portal verification for unknown, opted-out and replayed addresses", async () => {
    const app = createTestApp();
    mocks.customerFindFirst.mockResolvedValue({ id: "c1", emailOptIn: false, unsubscribedAt: new Date() });
    for (const email of ["unknown@example.com", "alice@example.com", "alice@example.com"]) {
      const response = await request(app)
        .post("/api/public/businesses/b1/subscribe")
        .send({ firstName: "Replacement", email, emailOptIn: true });

      expect(response.status).toBe(202);
      expect(response.body).toEqual({ verificationRequired: true });
    }
    expect(mocks.customerFindFirst).not.toHaveBeenCalled();
    expect(mocks.customerUpdate).not.toHaveBeenCalled();
    expect(mocks.customerCreate).not.toHaveBeenCalled();
    expect(mocks.notificationCreate).not.toHaveBeenCalled();
  });
});
