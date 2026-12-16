import { expect, test, type Page } from "@playwright/test";

async function seedCustomerSession(page: Page) {
  // Supabase v2 stores session under sb-<project-ref>-auth-token; for https://example.supabase.co ref is "example".
  await page.addInitScript(() => {
    const now = Math.floor(Date.now() / 1000);
    const session = {
      access_token: "fake-customer-jwt",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: now + 3600,
      refresh_token: "fake-refresh-token",
      user: {
        id: "cust-user-1",
        aud: "authenticated",
        role: "authenticated",
        email: "alice@example.com",
        email_confirmed_at: new Date().toISOString(),
      },
    };
    window.localStorage.setItem("sb-example-auth-token", JSON.stringify(session));
  });
}

test.describe("Customer Portal & Public Directory", () => {
  test("public /explore directory lists verified businesses, filters, and opens storefront", async ({
    page,
  }) => {
    await page.route("http://localhost:4000/api/directory/businesses**", async (route) => {
      const url = new URL(route.request().url());
      const q = url.searchParams.get("q") ?? "";
      const all = [
        {
          id: "biz-1",
          name: "Corner Bakery",
          description: "Fresh sourdough and espresso daily",
          category: "Coffee & Bakery",
          location: "Seattle, WA",
          website: "https://bakery.example.com",
          activeRewardsCount: 2,
          featuredReward: { title: "Free Espresso", pointsRequired: 100 },
        },
        {
          id: "biz-2",
          name: "Harbor Books",
          description: "Independent neighborhood bookstore",
          category: "Retail",
          location: "Portland, OR",
          website: null,
          activeRewardsCount: 0,
          featuredReward: null,
        },
      ];
      const filtered = q
        ? all.filter((b) => b.name.toLowerCase().includes(q.toLowerCase()))
        : all;

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          businesses: filtered,
          categories: ["Coffee & Bakery", "Retail"],
        }),
      });
    });

    await page.route("http://localhost:4000/api/directory/businesses/biz-1", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          business: {
            id: "biz-1",
            name: "Corner Bakery",
            description: "Fresh sourdough and espresso daily",
            category: "Coffee & Bakery",
            location: "Seattle, WA",
            website: "https://bakery.example.com",
          },
          rewards: [
            {
              id: "rew-1",
              title: "Free Espresso",
              description: "Any single espresso drink",
              exclusions: "Excludes seasonal specials",
              terms: "In-store only",
              expiresAt: "2027-12-31T23:59:59.999Z",
              maxRedemptionsPerCustomer: 2,
              pointsRequired: 100,
            },
          ],
        }),
      });
    });

    await page.goto("/customer/explore");
    await expect(page.getByRole("heading", { name: "Explore Local Businesses" })).toBeVisible();
    await expect(page.getByText("Corner Bakery")).toBeVisible();
    await expect(page.getByText("Free Espresso")).toBeVisible();
    await expect(page.getByText("✓ Verified").first()).toBeVisible();

    // Theme toggle switches data-theme between light and dark (startViewTransition applies on next frame)
    const toggle = page.getByRole("button", { name: /Switch to (dark|light) mode/ });
    const beforeTheme = await page.evaluate(() => document.documentElement.dataset.theme);
    await toggle.click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-theme",
      beforeTheme === "dark" ? "light" : "dark",
    );

    // Search filters results
    await page.getByLabel("Search businesses").fill("Corner");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByText("Corner Bakery")).toBeVisible();
    await expect(page.getByText("Harbor Books")).toHaveCount(0);

    // Storefront detail view shows rich reward details
    await page.getByRole("link", { name: /View & Enroll/i }).click();
    await expect(page.getByRole("heading", { name: "Corner Bakery" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Point Rewards Offered" })).toBeVisible();
    await expect(page.getByText("Exclusions: Excludes seasonal specials")).toBeVisible();
    await expect(page.getByText("Terms: In-store only")).toBeVisible();
    await expect(page.getByText("Limit 2 per customer")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in to enroll" })).toBeVisible();
  });

  test("authenticated customer toggles email subscription and claims & cancels a reward", async ({
    page,
  }) => {
    await seedCustomerSession(page);

    let emailOptIn = true;
    let pendingRedemptions: Array<{
      id: string;
      rewardId: string;
      rewardTitle: string;
      claimCode: string;
      pointsCost: number;
      createdAt: string;
    }> = [];

    await page.route("http://localhost:4000/api/portal/enrollments", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          enrollments: [
            {
              customerId: "cust-1",
              businessId: "biz-1",
              firstName: "Alice",
              lastName: "Chen",
              email: "alice@example.com",
              emailOptIn,
              unsubscribedAt: emailOptIn ? null : new Date().toISOString(),
              enrolledAt: "2026-05-01T10:00:00.000Z",
              pointsBalance: 140,
              activeRewardsCount: 1,
              business: {
                id: "biz-1",
                name: "Corner Bakery",
                description: "Fresh sourdough daily",
                website: null,
              },
            },
          ],
        }),
      });
    });

    await page.route(
      "http://localhost:4000/api/portal/enrollments/biz-1/subscription",
      async (route) => {
        const body = route.request().postDataJSON() as { emailOptIn: boolean };
        emailOptIn = body.emailOptIn;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            customerId: "cust-1",
            businessId: "biz-1",
            emailOptIn,
            unsubscribedAt: emailOptIn ? null : new Date().toISOString(),
          }),
        });
      },
    );

    await page.route("http://localhost:4000/api/portal/enrollments/biz-1", async (route) => {
      const reserved = pendingRedemptions.reduce((s, r) => s + r.pointsCost, 0);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          enrollment: {
            customerId: "cust-1",
            businessId: "biz-1",
            firstName: "Alice",
            lastName: "Chen",
            email: "alice@example.com",
            emailOptIn,
            unsubscribedAt: emailOptIn ? null : new Date().toISOString(),
            enrolledAt: "2026-05-01T10:00:00.000Z",
          },
          business: {
            id: "biz-1",
            name: "Corner Bakery",
            description: "Fresh sourdough daily",
            website: null,
          },
          pointsBalance: 140,
          availablePoints: 140 - reserved,
          rewards: [
            {
              id: "rew-1",
              title: "Free Espresso",
              description: "Any single espresso drink",
              exclusions: "Excludes seasonal specials",
              terms: "In-store only",
              expiresAt: "2027-12-31T23:59:59.999Z",
              maxRedemptionsPerCustomer: 2,
              pointsRequired: 100,
            },
          ],
          pendingRedemptions,
          transactions: [
            {
              id: "tx-1",
              points: 140,
              type: "EARN",
              reason: "In-store visits",
              createdAt: "2026-05-02T10:00:00.000Z",
            },
          ],
        }),
      });
    });

    await page.route(
      "http://localhost:4000/api/portal/enrollments/biz-1/rewards/rew-1/claim",
      async (route) => {
        const claim = {
          id: "red-1",
          rewardId: "rew-1",
          rewardTitle: "Free Espresso",
          claimCode: "K7M9P2",
          pointsCost: 100,
          createdAt: new Date().toISOString(),
        };
        pendingRedemptions = [claim];
        await route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({ redemption: claim, availablePoints: 40 }),
        });
      },
    );

    await page.route(
      "http://localhost:4000/api/portal/enrollments/biz-1/redemptions/red-1",
      async (route) => {
        pendingRedemptions = [];
        await route.fulfill({ status: 204 });
      },
    );

    await page.goto("/customer");
    await expect(page.getByRole("heading", { name: "Enrolled Businesses" })).toBeVisible();
    await expect(page.getByText("Corner Bakery")).toBeVisible();

    // Cancel email subscription right from dashboard
    await page.getByRole("button", { name: /Cancel email campaigns from Corner Bakery/i }).click();
    await expect(page.getByText(/Cancelled email campaigns from Corner Bakery/i)).toBeVisible();
    await expect(page.getByText("Unsubscribed")).toBeVisible();

    // Navigate to business detail, claim reward, verify code, then cancel claim
    await page.getByRole("link", { name: /View points & rewards/i }).click();
    await expect(page.getByRole("heading", { name: "Corner Bakery" })).toBeVisible();
    await page.getByRole("button", { name: "Claim reward" }).click();
    await expect(page.getByText("K7M9P2", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ready to Redeem" })).toBeVisible();

    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByText("K7M9P2", { exact: true })).toHaveCount(0);
    await expect(page.getByText(/released your reserved points/i)).toBeVisible();
  });

  test("caps rewards & activities at 5 with See all sub-pages and supports Unsubscribe all", async ({
    page,
  }) => {
    await seedCustomerSession(page);

    const optIns: Record<string, boolean> = { "biz-1": true, "biz-2": true };
    const rewards = Array.from({ length: 6 }, (_, i) => ({
      id: `rew-${i + 1}`,
      title: `Perk #${i + 1}`,
      description: `Perk description ${i + 1}`,
      exclusions: "No cash value",
      terms: "One per visit",
      pointsRequired: (i + 1) * 25,
    }));
    const transactions = Array.from({ length: 12 }, (_, i) => ({
      id: `tx-${i + 1}`,
      points: 10,
      type: "EARN" as const,
      reason: `Visit #${i + 1}`,
      createdAt: "2026-06-01T10:00:00.000Z",
    }));

    await page.route("http://localhost:4000/api/portal/enrollments", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          enrollments: ["biz-1", "biz-2"].map((id, idx) => ({
            customerId: `cust-${idx + 1}`,
            businessId: id,
            firstName: "Alice",
            lastName: "Chen",
            email: "alice@example.com",
            emailOptIn: optIns[id],
            unsubscribedAt: optIns[id] ? null : new Date().toISOString(),
            enrolledAt: "2026-05-01T10:00:00.000Z",
            pointsBalance: 120,
            activeRewardsCount: 6,
            business: {
              id,
              name: idx === 0 ? "Corner Bakery" : "Harbor Books",
              description: "Local favorite",
              website: null,
            },
          })),
        }),
      });
    });

    await page.route(
      "http://localhost:4000/api/portal/enrollments/*/subscription",
      async (route) => {
        const match = route.request().url().match(/enrollments\/([^/]+)\/subscription/);
        const id = match?.[1] ?? "biz-1";
        const body = route.request().postDataJSON() as { emailOptIn: boolean };
        optIns[id] = body.emailOptIn;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            customerId: "cust-1",
            businessId: id,
            emailOptIn: body.emailOptIn,
            unsubscribedAt: body.emailOptIn ? null : new Date().toISOString(),
          }),
        });
      },
    );

    await page.route("http://localhost:4000/api/portal/enrollments/biz-1", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          enrollment: {
            customerId: "cust-1",
            businessId: "biz-1",
            firstName: "Alice",
            lastName: "Chen",
            email: "alice@example.com",
            emailOptIn: optIns["biz-1"],
            unsubscribedAt: null,
            enrolledAt: "2026-05-01T10:00:00.000Z",
          },
          business: {
            id: "biz-1",
            name: "Corner Bakery",
            description: "Local favorite",
            website: null,
          },
          pointsBalance: 120,
          availablePoints: 120,
          rewards,
          pendingRedemptions: [],
          transactions,
        }),
      });
    });

    await page.goto("/customer");
    await page.getByRole("button", { name: "Unsubscribe all" }).click();
    await expect(
      page.getByText("Cancelled promotional emails from all 2 subscribed businesses."),
    ).toBeVisible();

    await page.goto("/customer/businesses/biz-1");
    await expect(page.getByText("Showing 5 of 6 rewards")).toBeVisible();
    await expect(page.getByText("Latest 5 of 12")).toBeVisible();

    await page.getByRole("link", { name: /See all rewards/i }).click();
    await expect(page.getByRole("heading", { name: "All Point Rewards (6)" })).toBeVisible();
    await expect(page.getByText("Perk #6")).toBeVisible();

    await page.goto("/customer/businesses/biz-1");
    await page.getByRole("link", { name: /See all activities/i }).click();
    await expect(page.getByRole("heading", { name: "All Points Activity (12)" })).toBeVisible();
    await expect(page.getByText("Showing 1–10 of 12")).toBeVisible();
  });
});
