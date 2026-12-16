import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCustomerRouter } from "./customer.ts";

const mocks = {
  businessFindUnique: vi.fn(),
  customerFindMany: vi.fn(),
  customerCreate: vi.fn(),
  customerCreateMany: vi.fn(),
  customerUpdateMany: vi.fn(),
  customerFindFirst: vi.fn(),
  customerDeleteMany: vi.fn(),
};

function createTestApp() {
  const fakeRequireAuth = async (req: any, _res: any, next: any) => {
    req.user = {
      id: "user-1",
      email: "jason@example.com",
    };

    next();
  };

  const mockDb = {
    business: {
      findUnique: mocks.businessFindUnique,
    },
    customer: {
      findMany: mocks.customerFindMany,
      create: mocks.customerCreate,
      createMany: mocks.customerCreateMany,
      updateMany: mocks.customerUpdateMany,
      findFirst: mocks.customerFindFirst,
      deleteMany: mocks.customerDeleteMany,
    },
  };

  const customerRouter = createCustomerRouter(mockDb as any, fakeRequireAuth);

  const app = express();

  app.use(express.json());

  app.use("/businesses/:businessId/customer", customerRouter);

  return app;
}

describe("customer routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetAllMocks();
  });

  it("GET /businesses/:businessId/customer returns customers for an owned business", async () => {
    mocks.businessFindUnique.mockResolvedValue({
      id: "business-1",
      ownerId: "user-1",
      name: "Jason's Test Business",
    });

    mocks.customerFindMany.mockResolvedValue([
      {
        id: "customer-1",
        ownerId: "user-1",
        businessId: "business-1",
        firstName: "Alice",
        lastName: "Chen",
        email: "alice@example.com",
        phone: "1234567890",
        emailOptIn: true,
        smsOptIn: false,
        unsubscribedAt: null,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      },
    ]);

    const response = await request(createTestApp()).get(
      "/businesses/business-1/customer",
    );

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].id).toBe("customer-1");
    expect(response.body[0].businessId).toBe("business-1");

    expect(mocks.businessFindUnique).toHaveBeenCalledWith({
      where: {
        id_ownerId: {
          id: "business-1",
          ownerId: "user-1",
        },
      },
    });

    expect(mocks.customerFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          businessId: "business-1",
          ownerId: "user-1",
        },
        orderBy: {
          createdAt: "desc",
        },
      }),
    );
  });

  it("GET /businesses/:businessId/customer returns 404 when business is not owned", async () => {
    mocks.businessFindUnique.mockResolvedValue(null);

    const response = await request(createTestApp()).get(
      "/businesses/business-1/customer",
    );

    expect(response.status).toBe(404);
    expect(mocks.customerFindMany).not.toHaveBeenCalled();
  });

  it("POST /businesses/:businessId/customer creates a customer for an owned business", async () => {
    mocks.businessFindUnique.mockResolvedValue({
      id: "business-1",
      ownerId: "user-1",
      name: "Jason's Test Business",
    });

    mocks.customerCreate.mockResolvedValue({
      id: "customer-1",
      ownerId: "user-1",
      businessId: "business-1",
      firstName: "Alice",
      lastName: "Chen",
      email: "alice@example.com",
      phone: "1234567890",
      emailOptIn: true,
      smsOptIn: false,
      unsubscribedAt: null,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    });

    const response = await request(createTestApp())
      .post("/businesses/business-1/customer")
      .send({
        firstName: "Alice",
        lastName: "Chen",
        email: "alice@example.com",
        phone: "1234567890",
        emailOptIn: true,
        smsOptIn: false,
      });

    expect(response.status).toBe(201);
    expect(response.body.id).toBe("customer-1");
    expect(response.body.businessId).toBe("business-1");
    expect(response.body.ownerId).toBe("user-1");

    expect(mocks.customerCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          ownerId: "user-1",
          businessId: "business-1",
          firstName: "Alice",
          lastName: "Chen",
          email: "alice@example.com",
          phone: "1234567890",
          emailOptIn: true,
          smsOptIn: false,
        }),
      }),
    );
  });

  it("POST /businesses/:businessId/customer saves private notes, and an empty note as null", async () => {
    mocks.businessFindUnique.mockResolvedValue({ id: "business-1", ownerId: "user-1" });
    mocks.customerCreate.mockResolvedValue({ id: "customer-2" });

    await request(createTestApp())
      .post("/businesses/business-1/customer")
      .send({ firstName: "Ada", notes: "Prefers rye" });
    await request(createTestApp())
      .post("/businesses/business-1/customer")
      .send({ firstName: "Grace", notes: "" });

    expect(mocks.customerCreate.mock.calls[0][0].data.notes).toBe("Prefers rye");
    expect(mocks.customerCreate.mock.calls[1][0].data.notes).toBeNull();
  });

  it("POST /businesses/:businessId/customer rejects notes over 2,000 characters", async () => {
    const response = await request(createTestApp())
      .post("/businesses/business-1/customer")
      .send({ firstName: "Ada", notes: "x".repeat(2001) });

    expect(response.status).toBe(400);
    expect(mocks.customerCreate).not.toHaveBeenCalled();
  });

  it("POST /businesses/:businessId/customer rejects invalid customer data", async () => {
    const response = await request(createTestApp())
      .post("/businesses/business-1/customer")
      .send({
        email: "not-an-email",
        emailOptIn: true,
        smsOptIn: false,
      });

    expect(response.status).toBe(400);
    expect(mocks.customerCreate).not.toHaveBeenCalled();
  });



  it("PUT /businesses/:businessId/customer/:customerId updates a customer for an owned business", async () => {
  mocks.businessFindUnique.mockResolvedValue({
    id: "business-1",
    ownerId: "user-1",
    name: "Jason's Test Business",
  });

  mocks.customerUpdateMany.mockResolvedValue({
    count: 1,
  });

  mocks.customerFindFirst
    .mockResolvedValueOnce({
      id: "customer-1",
      email: "alice.updated@example.com",
      emailOptIn: true,
      smsOptIn: false,
      unsubscribedAt: null,
    })
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({
      id: "customer-1",
      ownerId: "user-1",
      businessId: "business-1",
      firstName: "Alice Updated",
      lastName: "Chen",
      email: "alice.updated@example.com",
      phone: "1234567890",
      emailOptIn: true,
      smsOptIn: false,
      unsubscribedAt: null,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-02T00:00:00.000Z"),
    });

  const response = await request(createTestApp())
    .put("/businesses/business-1/customer/customer-1")
    .send({
      firstName: "Alice Updated",
      lastName: "Chen",
      email: "alice.updated@example.com",
      phone: "1234567890",
      emailOptIn: true,
      smsOptIn: false,
    });

  expect(response.status).toBe(200);
  expect(response.body.id).toBe("customer-1");
  expect(response.body.firstName).toBe("Alice Updated");
  expect(response.body.email).toBe("alice.updated@example.com");

  expect(mocks.customerUpdateMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        id: "customer-1",
        businessId: "business-1",
        ownerId: "user-1",
        email: "alice.updated@example.com",
      },
      data: expect.objectContaining({
        firstName: "Alice Updated",
        lastName: "Chen",
        email: "alice.updated@example.com",
        phone: "1234567890",
        emailOptIn: true,
        smsOptIn: false,
        unsubscribedAt: null,
      }),
    }),
  );

  expect(mocks.customerFindFirst).toHaveBeenCalledWith({
    omit: { unsubscribeToken: true },
    where: {
      id: "customer-1",
      businessId: "business-1",
      ownerId: "user-1",
    },
  });
});



it("PUT /businesses/:businessId/customer/:customerId returns 404 when customer is not found", async () => {
  mocks.businessFindUnique.mockResolvedValue({
    id: "business-1",
    ownerId: "user-1",
    name: "Jason's Test Business",
  });

  mocks.customerFindFirst.mockResolvedValue(null);

  const response = await request(createTestApp())
    .put("/businesses/business-1/customer/customer-1")
    .send({
      firstName: "Alice Updated",
      lastName: "Chen",
      email: "alice.updated@example.com",
      phone: "1234567890",
      emailOptIn: true,
      smsOptIn: false,
    });

  expect(response.status).toBe(404);
  expect(response.body.error).toBe("Customer not found");
  expect(mocks.customerUpdateMany).not.toHaveBeenCalled();
});

it("POST with no opt-in leaves unsubscribedAt null instead of marking as unsubscribed", async () => {
  mocks.businessFindUnique.mockResolvedValue({ id: "business-1", ownerId: "user-1" });
  mocks.customerCreate.mockResolvedValue({ id: "customer-3", unsubscribedAt: null });

  const response = await request(createTestApp())
    .post("/businesses/business-1/customer")
    .send({ firstName: "Bob", email: "bob@example.com", emailOptIn: false, smsOptIn: false });

  expect(response.status).toBe(201);
  expect(mocks.customerCreate.mock.calls[0][0].data.unsubscribedAt).toBeNull();
});

it("refuses to transfer a linked account to another address", async () => {
  mocks.businessFindUnique.mockResolvedValue({ id: "business-1" });
  mocks.customerFindFirst.mockResolvedValueOnce({
    id: "customer-1", email: "old@example.com", userId: "linked-user",
  }).mockResolvedValueOnce(null);
  await request(createTestApp())
    .put("/businesses/business-1/customer/customer-1")
    .send({ firstName: "Alice", email: "new@example.com" })
    .expect(409);
  expect(mocks.customerUpdateMany).not.toHaveBeenCalled();
});

it.each([0, 1])("only changes unlinked addresses without history and resets consent (updated %i)", async (count) => {
  mocks.businessFindUnique.mockResolvedValue({ id: "business-1" });
  mocks.customerFindFirst.mockResolvedValueOnce({
    id: "customer-1", email: "old@example.com", userId: null, emailOptIn: true,
  }).mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "customer-1" });
  mocks.customerUpdateMany.mockResolvedValueOnce({ count });
  await request(createTestApp())
    .put("/businesses/business-1/customer/customer-1")
    .send({ firstName: "Alice", email: "new@example.com", emailOptIn: true })
    .expect(count ? 200 : 409);
  expect(mocks.customerUpdateMany).toHaveBeenCalledWith({
    where: expect.objectContaining({
      userId: null, email: "old@example.com", pointTransactions: { none: {} }, redemptions: { none: {} },
    }),
    data: expect.objectContaining({ emailOptIn: false, unsubscribeToken: expect.any(String) }),
  });
});

it("PUT preserves existing unsubscribedAt and does not mark never-opted-in customers as unsubscribed", async () => {
  const originalUnsubscribedAt = new Date("2026-02-01T00:00:00.000Z");
  mocks.businessFindUnique.mockResolvedValue({ id: "business-1", ownerId: "user-1" });
  mocks.customerUpdateMany.mockResolvedValue({ count: 1 });

  // Case 1: already unsubscribed -> timestamp is preserved
  mocks.customerFindFirst
    .mockResolvedValueOnce({
      id: "customer-1",
      emailOptIn: false,
      smsOptIn: false,
      unsubscribedAt: originalUnsubscribedAt,
    })
    .mockResolvedValueOnce({ id: "customer-1", unsubscribedAt: originalUnsubscribedAt });

  await request(createTestApp())
    .put("/businesses/business-1/customer/customer-1")
    .send({ firstName: "Bob", notes: "Updated note", emailOptIn: false, smsOptIn: false });

  expect(mocks.customerUpdateMany.mock.calls[0][0].data.unsubscribedAt).toEqual(
    originalUnsubscribedAt,
  );

  // Case 2: never opted in -> stays null
  mocks.customerFindFirst
    .mockResolvedValueOnce({
      id: "customer-2",
      emailOptIn: false,
      smsOptIn: false,
      unsubscribedAt: null,
    })
    .mockResolvedValueOnce({ id: "customer-2", unsubscribedAt: null });

  await request(createTestApp())
    .put("/businesses/business-1/customer/customer-2")
    .send({ firstName: "Cara", emailOptIn: false, smsOptIn: false });

  expect(mocks.customerUpdateMany.mock.calls[1][0].data.unsubscribedAt).toBeNull();

  // Case 3: previously opted in -> opting out sets unsubscribedAt
  mocks.customerFindFirst
    .mockResolvedValueOnce({
      id: "customer-3",
      emailOptIn: true,
      smsOptIn: false,
      unsubscribedAt: null,
    })
    .mockResolvedValueOnce({ id: "customer-3" });

  await request(createTestApp())
    .put("/businesses/business-1/customer/customer-3")
    .send({ firstName: "Dan", emailOptIn: false, smsOptIn: false });

  expect(mocks.customerUpdateMany.mock.calls[2][0].data.unsubscribedAt).toBeInstanceOf(
    Date,
  );
});


it("DELETE /businesses/:businessId/customer/:customerId deletes a customer for an owned business", async () => {
  mocks.businessFindUnique.mockResolvedValue({
    id: "business-1",
    ownerId: "user-1",
    name: "Jason's Test Business",
  });

  mocks.customerDeleteMany.mockResolvedValue({
    count: 1,
  });

  const response = await request(createTestApp()).delete(
    "/businesses/business-1/customer/customer-1",
  );

  expect(response.status).toBe(204);

  expect(mocks.customerDeleteMany).toHaveBeenCalledWith({
    where: {
      id: "customer-1",
      businessId: "business-1",
      ownerId: "user-1",
    },
  });
});


it("DELETE /businesses/:businessId/customer/:customerId returns 404 when customer is not found", async () => {
  mocks.businessFindUnique.mockResolvedValue({
    id: "business-1",
    ownerId: "user-1",
    name: "Jason's Test Business",
  });

  mocks.customerDeleteMany.mockResolvedValue({
    count: 0,
  });

  const response = await request(createTestApp()).delete(
    "/businesses/business-1/customer/customer-1",
  );

  expect(response.status).toBe(404);
  expect(response.body.error).toBe("Customer not found");
});

it("never sends the customer unsubscribe token to the client", async () => {
    mocks.businessFindUnique.mockResolvedValue({ id: "business-1", ownerId: "user-1" });
    mocks.customerFindMany.mockResolvedValue([]);
    mocks.customerCreate.mockResolvedValue({ id: "customer-1" });
    mocks.customerUpdateMany.mockResolvedValue({ count: 1 });
    mocks.customerFindFirst
      .mockResolvedValueOnce({ id: "customer-1", emailOptIn: false, smsOptIn: false, unsubscribedAt: null })
      .mockResolvedValueOnce({ id: "customer-1" });
    const app = createTestApp();

    await request(app).get("/businesses/business-1/customer");
    await request(app).post("/businesses/business-1/customer").send({ firstName: "Alice", emailOptIn: false });
    await request(app).put("/businesses/business-1/customer/customer-1").send({ firstName: "Alice", emailOptIn: false });

    expect(mocks.customerFindMany).toHaveBeenCalledWith(expect.objectContaining({ omit: { unsubscribeToken: true } }));
    expect(mocks.customerCreate).toHaveBeenCalledWith(expect.objectContaining({ omit: { unsubscribeToken: true } }));
    expect(mocks.customerFindFirst).toHaveBeenLastCalledWith(expect.objectContaining({ omit: { unsubscribeToken: true } }));
  });

  it("POST /bulk-delete deletes multiple owned customers at once", async () => {
    mocks.businessFindUnique.mockResolvedValue({ id: "business-1", ownerId: "user-1" });
    mocks.customerDeleteMany.mockResolvedValue({ count: 2 });

    const response = await request(createTestApp())
      .post("/businesses/business-1/customer/bulk-delete")
      .send({ ids: ["c-1", "c-2"] });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ deletedCount: 2 });
    expect(mocks.customerDeleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["c-1", "c-2"] }, businessId: "business-1", ownerId: "user-1" },
    });
  });

  it("POST /import validates, deduplicates existing & in-batch emails, and imports customers", async () => {
    mocks.businessFindUnique.mockResolvedValue({ id: "business-1", ownerId: "user-1" });
    mocks.customerFindMany.mockResolvedValue([{ email: "existing@example.com" }]);
    mocks.customerCreateMany.mockResolvedValue({ count: 2 });

    const response = await request(createTestApp())
      .post("/businesses/business-1/customer/import")
      .send({
        customers: [
          { firstName: "Ada", email: "ada@example.com", emailOptIn: true },
          { firstName: "DupExisting", email: "EXISTING@example.com", emailOptIn: true },
          { firstName: "DupBatch", email: "ADA@example.com", emailOptIn: true },
          { firstName: "Bob", email: "bob@example.com" },
        ],
      });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ importedCount: 2, skippedDuplicates: 2 });
    expect(mocks.customerCreateMany).toHaveBeenCalledWith({
      skipDuplicates: true,
      data: expect.arrayContaining([
        expect.objectContaining({ firstName: "Ada", emailOptIn: true, unsubscribedAt: null }),
        expect.objectContaining({ firstName: "Bob", emailOptIn: false, unsubscribedAt: null }),
      ]),
    });
  });

  it("POST rejects duplicate email within the same business with 409", async () => {
    mocks.businessFindUnique.mockResolvedValue({ id: "business-1", ownerId: "user-1" });
    mocks.customerFindFirst.mockResolvedValue({ id: "existing-1" });

    const response = await request(createTestApp())
      .post("/businesses/business-1/customer")
      .send({ firstName: "Alice", email: "alice@example.com" });

    expect(response.status).toBe(409);
    expect(response.body.details?.[0]?.path).toEqual(["email"]);
    expect(mocks.customerCreate).not.toHaveBeenCalled();
  });
});
