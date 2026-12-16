import { expect, test } from "@playwright/test";

test("homepage loads without crashing", async ({ page }) => {
  const response = await page.goto("/");

  expect(response?.ok()).toBe(true);

  await expect(page.locator("body")).toBeVisible();
});

test("homepage shows auth actions", async ({ page }) => {
  await page.goto("/");

  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: /log in/i })).toBeVisible();
  await expect(header.getByRole("link", { name: /sign up/i })).toBeVisible();
});

test("homepage shows loyalty, customer portal, and coming next sections", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: /give regulars a reason to come back/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /a home for your customers, too/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /what we are building next/i })).toBeVisible();

  await expect(page.getByRole("link", { name: /explore businesses/i })).toHaveAttribute("href", "/customer/explore");
  await expect(page.getByRole("link", { name: /customer portal log in/i })).toHaveAttribute("href", "/customer/login");

  // Interactive loyalty card: record visits to unlock, then issue a 6-character claim code.
  const recordVisit = page.getByRole("button", { name: /record a visit/i });
  await recordVisit.click();
  await recordVisit.click();
  await page.getByRole("button", { name: /claim reward code/i }).click();
  await expect(page.getByText(/show this 6-character code at the counter/i)).toBeVisible();
});

test("login page shows an auth form", async ({ page }) => {
  await page.goto("/login");

  await expect(page.getByRole("heading", { name: /log in/i })).toBeVisible();
  await expect(page.getByPlaceholder("you@example.com")).toBeVisible();
  await expect(page.getByPlaceholder("Your password")).toBeVisible();
});
