import { expect, test } from "@playwright/test";
import { createAccount, goTo, openApp } from "./utils";

test.describe("Recurring transactions", () => {
  test("creates a recurring transaction and auto-generates its first occurrence", async ({ page }) => {
    await openApp(page);
    await goTo(page, "Accounts");
    await createAccount(page, { name: "Checking", initialBalance: "0" });

    await page.goto("/recurring");
    await page.getByRole("button", { name: "Add recurring" }).click();

    await page.getByLabel("Name").fill("Rent");
    await page.locator("#tx-block-account-0").selectOption({ label: "Checking (USD)" });
    await page.locator("#tx-block-amount-0").fill("800");
    await page.getByRole("button", { name: "Save" }).click();

    // Lands on the recurring list.
    await expect(page.getByRole("heading", { name: "Repeating transactions" })).toBeVisible();
    await expect(page.getByText("Rent")).toBeVisible();
    await expect(page.getByText("Monthly · since")).toBeVisible();

    // The first (due) occurrence was materialized as a real transaction.
    await goTo(page, "Transactions");
    await expect(page.getByText("Auto-generated")).toBeVisible();
    await expect(page.getByText("−$800.00")).toBeVisible();
  });

  test("pauses and resumes a recurring transaction", async ({ page }) => {
    await openApp(page);
    await goTo(page, "Accounts");
    await createAccount(page, { name: "Checking", initialBalance: "0" });

    await page.goto("/recurring");
    await page.getByRole("button", { name: "Add recurring" }).click();
    await page.getByLabel("Name").fill("Rent");
    await page.locator("#tx-block-account-0").selectOption({ label: "Checking (USD)" });
    await page.locator("#tx-block-amount-0").fill("800");
    await page.getByRole("button", { name: "Save" }).click();

    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByText("Paused")).toBeVisible();
    await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();

    await page.getByRole("button", { name: "Resume" }).click();
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  });
});
