import { expect, test } from "@playwright/test";
import { openApp } from "./utils";

test.describe("Dashboard", () => {
  test("shows summary cards computed from transactions", async ({ page }) => {
    await openApp(page);
    // Seed an account and two transactions through the UI.
    await page.getByRole("link", { name: "Accounts" }).click();
    await page.getByRole("button", { name: "Add account" }).click();
    await page.getByLabel("Name").fill("Checking");
    await page.getByLabel("Initial balance").fill("1000");
    await page.getByRole("button", { name: "Save" }).click();

    await page.getByRole("link", { name: "Transactions" }).click();
    await page.getByRole("button", { name: "Add transaction" }).click();
    await page.getByRole("button", { name: "Income" }).click();
    await page.getByLabel("Name").fill("Salary");
    await page.locator("#tx-block-account-0").selectOption({ label: "Checking (USD)" });
    await page.locator("#tx-block-amount-0").fill("3000");
    await page.getByRole("button", { name: "Save" }).click();

    await page.getByRole("button", { name: "Add transaction" }).click();
    await page.getByLabel("Name").fill("Lunch");
    await page.locator("#tx-block-account-0").selectOption({ label: "Checking (USD)" });
    await page.locator("#tx-block-amount-0").fill("200");
    await page.getByRole("button", { name: "Save" }).click();

    await page.getByRole("link", { name: "Dashboard" }).click();

    // Balance: 1000 + 3000 − 200 = 3800; income 3000; expense 200; net 2800.
    // Summary-card values are .text-2xl; scope to them so chart axis labels
    // (which can repeat the same number) don't cause strict-mode collisions.
    const summary = page.locator(".text-2xl");
    await expect(page.getByText("Total balance")).toBeVisible();
    await expect(summary.filter({ hasText: "$3,800.00" })).toBeVisible();
    await expect(summary.filter({ hasText: "$3,000.00" })).toBeVisible();
    await expect(summary.filter({ hasText: "$2,800.00" })).toBeVisible();

    // Charts render.
    await expect(page.getByText("Balance over time")).toBeVisible();
    await expect(page.getByText("Income vs expense")).toBeVisible();
    await expect(page.getByText("Spending by category")).toBeVisible();
  });
});
