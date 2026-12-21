import { defineConfig, devices } from "@playwright/test";

const CI = Boolean(process.env.CI);

/**
 * Browser tests of the built console against a running stack (`make e2e`).
 *
 * Traces and screenshots of a failure record what was typed and sent, passphrases
 * included. They stay in git-ignored folders; only CI publishes them, and its
 * accounts exist for one run.
 */
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/setup.ts",
  // One browser at a time: the tests share one site, one alert queue and one login budget.
  workers: 1,
  retries: CI ? 1 : 0,
  forbidOnly: CI,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:8080",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
});
