import { expect, type Page } from "@playwright/test";

/** Open the app and wait until the shell (bottom nav) has rendered. */
export async function openApp(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Dashboard" })).toBeVisible();
}

/** Navigate using the bottom tab bar. */
export async function goTo(page: Page, label: string): Promise<void> {
  await page.getByRole("link", { name: label }).click();
}

/** Create an account via the "Add account" dialog. */
export async function createAccount(
  page: Page,
  opts: {
    name: string;
    currency?: string;
    kind?: "cash" | "bank" | "card" | "investment" | "other";
    initialBalance?: string;
  }
): Promise<void> {
  await page.getByRole("button", { name: "Add account" }).click();
  await page.getByLabel("Name").fill(opts.name);
  if (opts.currency) await page.getByLabel("Currency").selectOption(opts.currency);
  if (opts.kind) await page.getByLabel("Kind").selectOption(opts.kind);
  if (opts.initialBalance !== undefined) {
    await page.getByLabel("Initial balance").fill(opts.initialBalance);
  }
  await page.getByRole("button", { name: "Save" }).click();
  // Wait until the new account is actually rendered in the list.
  await expect(page.getByText(opts.name)).toBeVisible();
}

/** Fill the shared "Name" field of a new-transaction form. */
export async function fillTxName(page: Page, name: string): Promise<void> {
  await page.getByLabel("Name").fill(name);
}
