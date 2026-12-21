import { test as base, type Page } from "@playwright/test";

export const SITE_ID = "site-alpha";

export const ACCOUNTS = {
  admin: {
    email: "admin@pids.local",
    secret: "SEED_ADMIN_PASSWORD",
    session: "E2E_ADMIN_SESSION",
  },
  operator: {
    email: "operator@pids.local",
    secret: "SEED_OPERATOR_PASSWORD",
    session: "E2E_OPERATOR_SESSION",
  },
} as const;
export type Role = keyof typeof ACCOUNTS;

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set: run the tests with \`make e2e\``);
  return value;
}

/** The seeded account's passphrase, from .env. */
export const passphrase = (role: Role): string => env(ACCOUNTS[role].secret);

/** Bearer header of the session that the global set-up opened for this role. */
export function bearer(role: Role): { Authorization: string } {
  const { access_token } = JSON.parse(env(ACCOUNTS[role].session)) as { access_token: string };
  return { Authorization: `Bearer ${access_token}` };
}

/** Open the console already signed in: the session is put where the console keeps it. */
export async function openAs(page: Page, role: Role, path = "/"): Promise<void> {
  await page.addInitScript((session) => {
    sessionStorage.setItem("pids.session", session);
  }, env(ACCOUNTS[role].session));
  await page.goto(path);
}

const TILE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNgAAIAAAUAAen63NgAAAAASUVORK5CYII=",
  "base64",
);

/**
 * Playwright's test, with the outside world cut off: map tiles are one clear pixel, and
 * nothing else leaves the console (above all not the camera preview on this machine).
 */
export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const home = new URL(baseURL ?? "").origin;
    await page.route(
      (url) => url.protocol.startsWith("http") && url.origin !== home,
      (route) =>
        new URL(route.request().url()).hostname === "server.arcgisonline.com"
          ? route.fulfill({
              contentType: "image/png",
              headers: { "Access-Control-Allow-Origin": "*" },
              body: TILE,
            })
          : route.abort(),
    );
    await use(page);
  },
});
export { expect } from "@playwright/test";
