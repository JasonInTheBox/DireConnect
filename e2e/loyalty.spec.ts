import { expect, test } from "@playwright/test";
import { business, campaign, customer, mockApi, signIn } from "./helpers/app";

const bakery = business("b1", "Corner Bakery");

test.describe("business loyalty console & campaigns pagination", () => {
  test("campaigns pagination defaults to 10 per page and switches page size at bottom", async ({
    page,
  }) => {
    const campaigns = Array.from({ length: 14 }, (_, i) =>
      campaign(`camp-${i + 1}`, "b1", {
        title: `Campaign #${i + 1}`,
        status: "DRAFT",
      }),
    );

    await signIn(page);
    await mockApi(page, { businesses: [bakery], campaigns: { b1: campaigns } });
    await page.goto("/businesses/b1/campaigns");

    const pagination = page.getByRole("navigation", { name: "Pagination" });
    await expect(pagination.getByText("Showing 1–10 of 14")).toBeVisible();
    await expect(page.getByRole("link", { name: "Campaign #1", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Campaign #11", exact: true })).toHaveCount(0);

    await pagination.getByLabel("Items per page").selectOption("25");
    await expect(pagination.getByText("Showing 1–14 of 14")).toBeVisible();
    await expect(page.getByRole("link", { name: "Campaign #14", exact: true })).toBeVisible();
  });

  test("loyalty hub caps previews, opens reward details popup, fulfills 6-char code, and links to sub-pages", async ({
    page,
  }) => {
    await signIn(page);
    await mockApi(page, {
      businesses: [bakery],
      customers: {
        b1: [
          customer("c1", "b1", { firstName: "Alice", lastName: "Chen", email: "alice@example.com" }),
        ],
      },
    });

    const rewards = Array.from({ length: 4 }, (_, i) => ({
      id: `r-${i + 1}`,
      title: `Reward ${i + 1}`,
      description: `Description for reward ${i + 1}`,
      exclusions: "Excludes gift cards",
      terms: "In-store only",
      expiresAt: "2027-12-31T23:59:59.999Z",
      maxRedemptionsPerCustomer: 2,
      pointsRequired: (i + 1) * 50,
      isActive: true,
    }));

    const notifications = Array.from({ length: 12 }, (_, i) => ({
      id: `n-${i + 1}`,
      type: i === 0 ? "REWARD_CLAIMED" : "CUSTOMER_ENROLLED",
      message: `Notification item #${i + 1}`,
      readAt: i < 2 ? null : "2026-06-01T00:00:00.000Z",
      createdAt: "2026-06-02T10:00:00.000Z",
    }));

    let balance = 120;
    const transactions = [
      {
        id: "tx-1",
        customerId: "c1",
        points: 120,
        type: "EARN",
        reason: "Initial visits",
        createdAt: "2026-06-01T10:00:00.000Z",
        customer: { id: "c1", firstName: "Alice", lastName: "Chen", email: "alice@example.com" },
      },
    ];

    let redemptions = [
      {
        id: "red-1",
        claimCode: "K7M9P2",
        pointsCost: 50,
        status: "PENDING",
        fulfilledAt: null,
        cancelledAt: null,
        createdAt: "2026-06-02T10:00:00.000Z",
        customer: { id: "c1", firstName: "Alice", lastName: "Chen", email: "alice@example.com" },
        reward: { id: "r-1", title: "Reward 1" },
      },
    ];

    await page.route("**/api/businesses/b1/rewards", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rewards) });
    });

    await page.route("**/api/businesses/b1/notifications", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ notifications, unreadCount: 2 }),
      });
    });

    await page.route("**/api/businesses/b1/redemptions", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ redemptions }),
      });
    });

    await page.route("**/api/businesses/b1/redemptions/fulfill-code", async (route) => {
      redemptions = redemptions.map((r) => ({ ...r, status: "FULFILLED" }));
      balance -= 50;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          redemption: { id: "red-1", claimCode: "K7M9P2", status: "FULFILLED" },
          pointsBalance: balance,
        }),
      });
    });

    await page.route("**/api/businesses/b1/customers/c1/points", async (route) => {
      if (route.request().method() === "POST") {
        const body = route.request().postDataJSON() as { points: number; type: string; reason: string };
        balance += body.points;
        const tx = {
          id: `tx-${transactions.length + 1}`,
          customerId: "c1",
          points: body.points,
          type: body.type,
          reason: body.reason,
          createdAt: new Date().toISOString(),
          customer: { id: "c1", firstName: "Alice", lastName: "Chen", email: "alice@example.com" },
        };
        transactions.unshift(tx);
        await route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({ transaction: tx, pointsBalance: balance }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ customerId: "c1", pointsBalance: balance, transactions }),
      });
    });

    await page.route("**/api/businesses/b1/activities**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ activities: transactions }),
      });
    });

    await page.goto("/businesses/b1/loyalty");
    await expect(page.getByRole("heading", { level: 1, name: "Loyalty & Rewards" })).toBeVisible();

    // Rewards preview capped at 3; clicking opens details dialog with exclusions & terms
    await expect(page.getByText("Showing 3 of 4 rewards")).toBeVisible();
    await page.getByRole("button", { name: /Reward 1/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Excludes gift cards")).toBeVisible();
    await expect(dialog.getByText("In-store only")).toBeVisible();
    await expect(dialog.getByText("2 per customer")).toBeVisible();
    await dialog.getByRole("button", { name: "Close", exact: true }).last().click();

    // Fulfill 6-char claim code
    await page.getByLabel("6-character claim code").fill("K7M9P2");
    await page.getByRole("button", { name: "Fulfill code" }).click();
    await expect(page.getByText("No pending customer reward claims right now.")).toBeVisible();

    // Quick-award +25 pts
    await page.getByRole("button", { name: "+25 pts" }).click();
    await expect(page.getByText("95 pts")).toBeVisible();

    // Recent Activity & Signups capped at 5 -> See all activities sub-page paginated at 10
    await expect(page.getByText("Showing latest 5 of 12")).toBeVisible();
    await page
      .locator("section[aria-labelledby='loyalty-notifications']")
      .getByRole("link", { name: /See all activities/i })
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: "All Recent Activity & Signups" }),
    ).toBeVisible();
    await expect(page.getByText("Showing 1–10 of 12")).toBeVisible();
  });
});
