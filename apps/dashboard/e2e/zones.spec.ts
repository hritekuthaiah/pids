import type { Page } from "@playwright/test";

import { expect, openAs, test } from "./support";

const NAME = "Armoury";
const RENAMED = "Armoury (UI test)";

async function rename(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "Edit zones" }).click();
  await page.getByLabel("Name of armoury").fill(name);
  await page.getByRole("button", { name: "Save zones" }).click();
  // the panel closes once the server has accepted the edit
  await expect(page.getByRole("button", { name: "Edit zones" })).toBeVisible();
}

test("an operator cannot edit zones", async ({ page }) => {
  await openAs(page, "operator");
  await expect(page.getByLabel("Live site map").getByText(NAME)).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit zones" })).toBeHidden();
});

test("an admin renames a zone and the name survives a reload", async ({ page }) => {
  const label = page.getByLabel("Live site map").getByText(/^Armoury/);
  await openAs(page, "admin");
  await expect(label).toBeVisible();

  await rename(page, RENAMED);
  await page.reload();
  await expect(label).toHaveText(RENAMED);

  await rename(page, NAME);
  await page.reload();
  await expect(label).toHaveText(NAME);
});
