import { expect, test } from "@playwright/test";
import { createAccount, goTo, openApp } from "./utils";

test.describe("Accounts", () => {
  test("creates an account and shows its derived balance", async ({ page }) => {
    await openApp(page);
    await goTo(page, "Accounts");

    await createAccount(page, { name: "Checking", currency: "USD", kind: "cash", initialBalance: "1000" });

    await expect(page.getByText("Checking")).toBeVisible();
    await expect(page.getByText("Cash · USD")).toBeVisible();
    // $1,000.00 appears three times: total balance, latest balance, initial balance.
    await expect(page.getByText("$1,000.00")).toHaveCount(3);
  });

  test("edits an account name", async ({ page }) => {
    await openApp(page);
    await goTo(page, "Accounts");
    await createAccount(page, { name: "Checking", initialBalance: "0" });

    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByLabel("Name").fill("Everyday Checking");
    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByText("Everyday Checking")).toBeVisible();
    await expect(page.getByText("Checking", { exact: true })).toHaveCount(0);
  });

  test("reconciles a balance via 'Set balance' (creates an adjustment)", async ({ page }) => {
    await openApp(page);
    await goTo(page, "Accounts");
    await createAccount(page, { name: "Checking", initialBalance: "1000" });

    await page.getByRole("button", { name: "Set balance" }).click();
    await page.getByLabel("Latest balance").fill("1200");
    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByText("$1,200.00")).toHaveCount(2); // latest + total
  });

  test("archives and then unarchives an account (restore)", async ({ page }) => {
    await openApp(page);
    await goTo(page, "Accounts");
    await createAccount(page, { name: "Savings", currency: "EUR", initialBalance: "500" });

    // Archive hides it. (exact match avoids the "Show archived" toggle.)
    await page.getByRole("button", { name: "Archive", exact: true }).click();
    await expect(page.getByText("Savings")).toHaveCount(0);

    // Show archived reveals it with a badge and an unarchive action.
    await page.getByRole("button", { name: "Show archived" }).click();
    await expect(page.getByText("Archived", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Restore", exact: true }).click();
    await expect(page.getByText("Savings")).toBeVisible();
    await expect(page.getByText("Archived", { exact: true })).toHaveCount(0);
  });

  test("flags missing FX rate for a foreign-currency account", async ({ page }) => {
    await openApp(page);
    await goTo(page, "Accounts");
    await createAccount(page, { name: "Checking", currency: "USD", initialBalance: "1000" });
    await createAccount(page, { name: "Savings", currency: "EUR", initialBalance: "500" });

    await expect(
      page.getByText(/could not be converted to the base currency/i)
    ).toBeVisible();
  });
});
