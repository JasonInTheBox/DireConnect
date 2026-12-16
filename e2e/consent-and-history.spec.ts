import { expect, test } from "@playwright/test";
import { business, campaign, mockApi, signIn } from "./helpers/app";

test("a public signup link directs visitors to verified enrollment without collecting an address", async ({
  page,
}) => {
  await page.route("**/api/public/businesses/b1/subscribe", (route) =>
    route.fulfill({ json: { id: "b1", name: "Bakery" } }),
  );
  await page.goto("/subscribe/b1");
  await expect(
    page.getByRole("link", { name: "Continue to the customer portal" }),
  ).toHaveAttribute("href", /\/customer\/explore\/b1$/);
  await expect(page.locator("input")).toHaveCount(0);
});

test("the delivery log shows cancellation and retries even with no deliveries", async ({
  page,
}) => {
  await signIn(page);
  const item = {
    ...campaign("k-1", "Offer"),
    attemptHistory: [
      {
        event: "retry" as const,
        at: "2026-01-01T10:00:00Z",
        recipientCount: 2,
      },
      { event: "cancelled" as const, at: "2026-01-01T10:01:00Z" },
    ],
  };
  await mockApi(page, {
    businesses: [business("b1", "Bakery")],
    campaigns: { b1: [item] },
  });
  await page.goto("/businesses/b1/campaigns/k-1/logs");
  const events = page
    .getByRole("region", { name: "Campaign history" })
    .getByRole("listitem");
  await expect(events).toHaveCount(2);
  await expect(events.first()).toContainText("Cancelled");
  await expect(events.last()).toContainText("Retry queued · 2 recipients");
});
