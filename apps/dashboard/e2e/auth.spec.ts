import { ACCOUNTS, expect, passphrase, test } from "./support";

const { email } = ACCOUNTS.operator;

test("a wrong passphrase is refused", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Operator ID").fill(email);
  await page.getByLabel("Passphrase").fill("not-the-passphrase");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByRole("alert")).toHaveText("Invalid credentials.");
  await expect(page.getByRole("form", { name: "Operator sign-in" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Sections" })).toBeHidden();
});

test("the right passphrase opens the console, and signing out closes it", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Operator ID").fill(email);
  await page.getByLabel("Passphrase").fill(passphrase("operator"));
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByRole("navigation", { name: "Sections" })).toBeVisible();
  await expect(page.getByLabel("Live site map")).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("form", { name: "Operator sign-in" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("form", { name: "Operator sign-in" })).toBeVisible();
});

for (const path of ["/", "/alerts", "/tags"]) {
  test(`${path} asks a signed-out visitor to sign in`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("form", { name: "Operator sign-in" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Sections" })).toBeHidden();
  });
}
