import { expect, test } from "@playwright/test";
import { openApp } from "./utils";

test.describe("Settings", () => {
  test("switches language to Russian and back", async ({ page }) => {
    await openApp(page);
    await page.getByRole("link", { name: "Settings" }).click();

    await page.locator("#language").selectOption("ru");
    await expect(page.getByRole("link", { name: "Счета" })).toBeVisible();

    await page.locator("#language").selectOption("en");
    await expect(page.getByRole("link", { name: "Accounts" })).toBeVisible();
  });

  test("switches theme to dark", async ({ page }) => {
    await openApp(page);
    await page.getByRole("link", { name: "Settings" }).click();

    await page.getByLabel("Theme").selectOption("dark");
    await expect(page.locator("html")).toHaveClass(/dark/);

    await page.getByLabel("Theme").selectOption("light");
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  });

  test("switches accent color", async ({ page }) => {
    await openApp(page);
    await page.getByRole("link", { name: "Settings" }).click();

    await page.getByLabel("Accent color").selectOption("blue");
    await expect
      .poll(() => page.evaluate(() => document.documentElement.getAttribute("data-accent")))
      .toBe("blue");
  });

  test("exports a backup file", async ({ page }) => {
    await openApp(page);
    await page.getByRole("link", { name: "Settings" }).click();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export backup" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/finance-tracker-backup-\d{4}-\d{2}-\d{2}\.json/);
  });

  test("imports a backup and shows the conflict summary", async ({ page }) => {
    await openApp(page);
    await page.getByRole("link", { name: "Settings" }).click();

    const backup = {
      schemaVersion: 1,
      exportedAt: "2026-12-01T00:00:00.000Z",
      accounts: [
        {
          id: "imported-account-1",
          name: "Imported Account",
          currency: "USD",
          kind: "bank",
          initialBalance: 999,
          archived: false,
          createdAt: "2026-12-01T00:00:00.000Z",
          updatedAt: "2026-12-01T00:00:00.000Z",
        },
      ],
      categories: [],
      subtypes: [],
      transactions: [],
      splitParts: [],
      syncMeta: [],
      recurring: [],
    };

    await page.locator('input[type="file"]').setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup)),
    });

    await expect(page.getByText("Import result")).toBeVisible();
    await expect(page.getByText("Added")).toBeVisible();
  });

  test("resets all data after confirmation", async ({ page }) => {
    await openApp(page);
    await page.getByRole("link", { name: "Accounts" }).click();
    await page.getByRole("button", { name: "Add account" }).click();
    await page.getByLabel("Name").fill("Checking");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Checking")).toBeVisible();

    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Reset all data" }).click();
    await expect(page.getByText("Reset all data?")).toBeVisible();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Reset all data" })
      .click();
    await expect(page.getByText("All data has been reset.")).toBeVisible();

    await page.getByRole("link", { name: "Accounts" }).click();
    await expect(
      page.getByText("No accounts yet. Add your first account to get started.")
    ).toBeVisible();
  });
});
