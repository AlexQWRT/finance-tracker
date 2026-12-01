import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

// Resolve the repo root and the single-file artifact relative to this spec, so
// the test works no matter where Playwright is invoked from.
const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const standaloneUrl = new URL("dist-single/index.html", new URL("..", import.meta.url)).href;

test.beforeAll("build the single-file bundle", ({}, testInfo) => {
  // Give the typecheck + Vite build enough time to finish in CI.
  testInfo.setTimeout(180_000);

  // Build the exact artifact that gets shipped in a release, so this test
  // guards the real "open from disk" behavior (and the hash-router fallback).
  execSync("npm run build:single", { cwd: projectRoot, stdio: "pipe" });
});

test.describe("standalone single-file build", () => {
  test("navigates between pages when opened from disk (file://)", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(String(error)));
    page.on("console", (message) => {
      if (message.type() === "error") pageErrors.push(message.text());
    });

    // Opening the artifact straight from disk is exactly how it's used as a
    // "standalone HTML" file. Path-based routing breaks here; hash routing must
    // not.
    await page.goto(standaloneUrl);

    // The root route redirects to the dashboard using a URL fragment, never a
    // path change.
    await expect(page).toHaveURL(/#\/dashboard$/);
    await expect(page.getByRole("link", { name: "Dashboard" })).toBeVisible();

    // Navigating through the bottom nav is where the original bug surfaced.
    await page.getByRole("link", { name: "Accounts" }).click();
    await expect(page).toHaveURL(/#\/accounts$/);
    await expect(page.getByRole("button", { name: "Add account" })).toBeVisible();

    await page.getByRole("link", { name: "Transactions" }).click();
    await expect(page).toHaveURL(/#\/transactions$/);

    // Browser back (and the app's navigate(-1) usages) must keep working.
    await page.goBack();
    await expect(page).toHaveURL(/#\/accounts$/);

    expect(pageErrors).toEqual([]);
  });
});
