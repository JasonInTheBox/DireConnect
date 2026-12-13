import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDirectoryRouter } from "./directory.ts";

const mocks = {
  businessFindMany: vi.fn(),
  businessFindFirst: vi.fn(),
};

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use(
    "/api/directory",
    createDirectoryRouter({
      business: {
        findMany: mocks.businessFindMany,
        findFirst: mocks.businessFindFirst,
      },
    } as any),
  );
  return app;
}

describe("public business directory routes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("GET /businesses lists public businesses with categories and hides private fields", async () => {
    mocks.businessFindMany
      .mockResolvedValueOnce([
        {
          id: "b1",
          name: "Corner Bakery",
          description: "Sourdough & espresso",
          category: "Coffee & Bakery",
          location: "Seattle, WA",
          website: "https://bakery.example.com",
          _count: { rewards: 3 },
          rewards: [{ title: "Free Espresso", pointsRequired: 100 }],
        },
      ])
      .mockResolvedValueOnce([{ category: "Coffee & Bakery" }, { category: "Dining" }]);

    const res = await request(createTestApp()).get(
      "/api/directory/businesses?q=bakery&category=Coffee%20%26%20Bakery",
    );

    expect(res.status).toBe(200);
    expect(res.body.categories).toEqual(["Coffee & Bakery", "Dining"]);
    expect(res.body.businesses).toEqual([
      {
        id: "b1",
        name: "Corner Bakery",
        description: "Sourdough & espresso",
        category: "Coffee & Bakery",
        location: "Seattle, WA",
        website: "https://bakery.example.com",
        activeRewardsCount: 3,
        featuredReward: { title: "Free Espresso", pointsRequired: 100 },
      },
    ]);
    expect(res.body.businesses[0].ownerId).toBeUndefined();
    expect(mocks.businessFindMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({
          isPublic: true,
          verificationStatus: "VERIFIED",
          category: { equals: "Coffee & Bakery", mode: "insensitive" },
          OR: expect.any(Array),
        }),
      }),
    );
  });

  it("GET /businesses/:businessId returns public storefront and active rewards", async () => {
    mocks.businessFindFirst.mockResolvedValue({
      id: "b1",
      name: "Corner Bakery",
      description: "Sourdough & espresso",
      category: "Coffee & Bakery",
      location: "Seattle, WA",
      website: "https://bakery.example.com",
      rewards: [
        {
          id: "r1",
          title: "Free Espresso",
          description: "Any single shot",
          pointsRequired: 100,
        },
      ],
    });

    const res = await request(createTestApp()).get("/api/directory/businesses/b1");

    expect(res.status).toBe(200);
    expect(res.body.business.name).toBe("Corner Bakery");
    expect(res.body.rewards).toHaveLength(1);
    expect(res.body.rewards[0].pointsRequired).toBe(100);
  });

  it("GET /businesses/:businessId returns 404 for private or missing businesses", async () => {
    mocks.businessFindFirst.mockResolvedValue(null);

    const res = await request(createTestApp()).get("/api/directory/businesses/b-private");

    expect(res.status).toBe(404);
  });
});
