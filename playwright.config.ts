import { defineConfig, devices } from "@playwright/test";

// End-to-end tests drive the real app in a headless Chromium browser, exactly
// mirroring the manual UI checks in ../MANUAL_TEST_REPORT.md. Each test runs in
// a fresh browser context, so IndexedDB (Dexie) and localStorage start clean
// and the app seeds its default categories on first load.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : 1,
  reporter: [["list"]],
  timeout: 30_000,
  use: {
    baseURL: "http://localhost:5173",
    trace: "on-first-retry",
    locale: "en-US",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run dev -- --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
