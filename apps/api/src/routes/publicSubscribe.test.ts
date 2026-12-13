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

  it("POST /:businessId/subscribe requires explicit emailOptIn: true", async () => {
    const res = await request(createTestApp())
      .post("/api/public/businesses/b1/subscribe")
      .send({ firstName: "Alice", email: "alice@example.com", emailOptIn: false });

    expect(res.status).toBe(400);
    expect(mocks.customerCreate).not.toHaveBeenCalled();
  });

  it("POST /:businessId/subscribe creates a new opted-in customer tagged Web signup", async () => {
    mocks.businessFindUnique.mockResolvedValue({ id: "b1", ownerId: "u1", name: "Corner Bakery" });
    mocks.customerFindFirst.mockResolvedValue(null);
    mocks.customerCreate.mockResolvedValue({ id: "c1" });

    const res = await request(createTestApp())
      .post("/api/public/businesses/b1/subscribe")
      .send({ firstName: "Alice", lastName: "Chen", email: "alice@example.com", emailOptIn: true });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ subscribed: true, updated: false, businessName: "Corner Bakery" });
    expect(mocks.customerCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ownerId: "u1",
        businessId: "b1",
        firstName: "Alice",
        email: "alice@example.com",
        emailOptIn: true,
        unsubscribedAt: null,
        tags: ["Web signup"],
      }),
      select: { id: true },
    });
    expect(mocks.notificationCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ownerId: "u1",
        businessId: "b1",
        customerId: "c1",
        type: "CUSTOMER_ENROLLED",
      }),
    });
  });

  it("POST /:businessId/subscribe re-opts in an existing customer without creating a duplicate", async () => {
    mocks.businessFindUnique.mockResolvedValue({ id: "b1", ownerId: "u1", name: "Corner Bakery" });
    mocks.customerFindFirst.mockResolvedValue({ id: "c1", tags: ["VIP"] });
    mocks.customerUpdate.mockResolvedValue({ id: "c1" });

    const res = await request(createTestApp())
      .post("/api/public/businesses/b1/subscribe")
      .send({ firstName: "Alice", email: "alice@example.com", emailOptIn: true });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ subscribed: true, updated: true, businessName: "Corner Bakery" });
    expect(mocks.customerUpdate).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: expect.objectContaining({
        emailOptIn: true,
        unsubscribedAt: null,
        tags: ["VIP", "Web signup"],
      }),
    });
  });
});
