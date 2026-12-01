import { expect, test } from "@playwright/test";
import { createAccount, goTo, openApp } from "./utils";

test.describe("Transactions", () => {
  test("creates an income with a running balance", async ({ page }) => {
    await openApp(page);
    await goTo(page, "Accounts");
    await createAccount(page, { name: "Checking", initialBalance: "1000" });
    await goTo(page, "Transactions");

    await page.getByRole("button", { name: "Add transaction" }).click();
    await page.getByRole("button", { name: "Income" }).click();
    await page.getByLabel("Name").fill("Salary");
    await page.locator("#tx-block-account-0").selectOption({ label: "Checking (USD)" });
    await page.locator("#tx-block-amount-0").fill("3000");
    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByText("Salary")).toBeVisible();
    await expect(page.getByText("+$3,000.00")).toBeVisible();
    await expect(page.getByText("Checking: $4,000.00")).toBeVisible();
  });

  test("creates an expense and picks a category (subtype)", async ({ page }) => {
    await openApp(page);
    await goTo(page, "Accounts");
    await createAccount(page, { name: "Checking", initialBalance: "1000" });
    await goTo(page, "Transactions");

    await page.getByRole("button", { name: "Add transaction" }).click();
    await page.getByLabel("Name").fill("Groceries run");
    await page.locator("#tx-block-account-0").selectOption({ label: "Checking (USD)" });
    await page.locator("#tx-block-amount-0").fill("150");
    // Open the category popup and choose a subtype under "Groceries".
    await page.getByRole("button", { name: /Other ▾/ }).click();
    await page.getByRole("button", { name: "Supermarket", exact: true }).click();
    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByText("Groceries run")).toBeVisible();
    await expect(page.getByText("Supermarket")).toBeVisible();
    await expect(page.getByText("−$150.00")).toBeVisible();
  });

  test("transfer deducts the fee from the source balance", async ({ page }) => {
    await openApp(page);
    await goTo(page, "Accounts");
    await createAccount(page, { name: "Checking", initialBalance: "1000" });
    await createAccount(page, { name: "Wallet", initialBalance: "0" });
    await goTo(page, "Transactions");

    await page.getByRole("button", { name: "Add transaction" }).click();
    await page.getByRole("button", { name: "Transfer" }).click();
    await page.getByLabel("From account").selectOption({ label: "Checking (USD)" });
    await page.getByLabel("To account").selectOption({ label: "Wallet (USD)" });
    await page.locator("#tx-from-amount").fill("500");
    await page.locator("#tx-to-amount").fill("500");
    await page.locator("#tx-fee").fill("5");
    await page.getByRole("button", { name: "Save" }).click();

    // Source: 1000 − 500 − 5 = 495; destination: 0 + 500 = 500.
    await goTo(page, "Accounts");
    await expect(page.getByText("Checking")).toBeVisible();
    await expect(page.getByText("$495.00")).toBeVisible();
    await expect(page.getByText("$500.00")).toBeVisible();
  });

  test("creates a split transaction with multiple parts", async ({ page }) => {
    await openApp(page);
    await goTo(page, "Accounts");
    await createAccount(page, { name: "Checking", initialBalance: "0" });
    await createAccount(page, { name: "Wallet", initialBalance: "0" });
    await goTo(page, "Transactions");

    await page.getByRole("button", { name: "Add transaction" }).click();
    await page.getByRole("button", { name: "Split" }).click();
    await page.locator("#tx-block-account-0").selectOption({ label: "Checking (USD)" });
    await page.locator("#tx-block-amount-0").fill("100");
    await page.locator("#tx-block-account-1").selectOption({ label: "Wallet (USD)" });
    await page.locator("#tx-block-amount-1").fill("50");
    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByText("Split")).toBeVisible();
    await expect(page.getByText("2 parts")).toBeVisible();
    await expect(page.getByText("$150.00")).toBeVisible();
  });

  test("deletes a transaction", async ({ page }) => {
    await openApp(page);
    await goTo(page, "Accounts");
    await createAccount(page, { name: "Checking", initialBalance: "0" });
    await goTo(page, "Transactions");

    await page.getByRole("button", { name: "Add transaction" }).click();
    await page.getByRole("button", { name: "Income" }).click();
    await page.locator("#tx-block-account-0").selectOption({ label: "Checking (USD)" });
    await page.locator("#tx-block-amount-0").fill("100");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("+$100.00")).toBeVisible();

    // Deleting now requires confirmation.
    await page.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("Delete transaction?")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("+$100.00")).toHaveCount(0);
    await expect(page.getByText("No transactions yet.")).toBeVisible();
  });

  test("filters the list by search text", async ({ page }) => {
    await openApp(page);
    await goTo(page, "Accounts");
    await createAccount(page, { name: "Checking", initialBalance: "0" });
    await goTo(page, "Transactions");

    // Create two transactions.
    await page.getByRole("button", { name: "Add transaction" }).click();
    await page.getByRole("button", { name: "Income" }).click();
    await page.getByLabel("Name").fill("Salary");
    await page.locator("#tx-block-account-0").selectOption({ label: "Checking (USD)" });
    await page.locator("#tx-block-amount-0").fill("1000");
    await page.getByRole("button", { name: "Save" }).click();

    await page.getByRole("button", { name: "Add transaction" }).click();
    await page.getByLabel("Name").fill("Rent");
    await page.locator("#tx-block-account-0").selectOption({ label: "Checking (USD)" });
    await page.locator("#tx-block-amount-0").fill("500");
    await page.getByRole("button", { name: "Save" }).click();

    // Filter by search.
    await page.getByRole("button", { name: "Filters" }).click();
    await page.getByLabel("Search").fill("Salary");
    await page.getByRole("button", { name: "Apply" }).click();

    await expect(page.getByText("Salary")).toBeVisible();
    await expect(page.getByText("Rent")).toHaveCount(0);
  });

  test("preselects the 'Other' category on a new transaction", async ({ page }) => {
    await openApp(page);
    await page.goto("/transactions/new");
    // Default kind is Expense; the system "Other" subtype must be preselected.
    await expect(page.getByRole("button", { name: /Other ▾/ })).toBeVisible();
  });

  test("prompts before leaving a form with unsaved changes", async ({ page }) => {
    await openApp(page);
    await page.goto("/transactions/new");

    await page.getByLabel("Name").fill("Draft");

    // Back is blocked while the form is dirty.
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByText("Discard unsaved changes?")).toBeVisible();

    // "Stay" keeps the draft.
    await page.getByRole("button", { name: "Stay" }).click();
    await expect(page.getByText("Discard unsaved changes?")).toHaveCount(0);
    await expect(page.getByLabel("Name")).toHaveValue("Draft");

    // "Discard" leaves the form for the transactions list.
    await page.getByRole("button", { name: "Back" }).click();
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(page.getByRole("heading", { name: "Transactions" })).toBeVisible();
  });
});
