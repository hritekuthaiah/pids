import { expect, openAs, test } from "./support";

test("the tag registry lists who carries a tag and who is revoked", async ({ page }) => {
  await openAs(page, "operator");
  await page.getByRole("link", { name: "Tags" }).click();

  await expect(page.getByRole("heading", { name: "Cooperative tag registry" })).toBeVisible();
  await expect(page.getByRole("row", { name: /^patrol-alpha/ })).toContainText("Authorised");
  await expect(page.getByRole("row", { name: /^badge-0999/ })).toContainText("Revoked");
  await expect(page.getByText("Only administrators can change tag authorisation.")).toBeVisible();
});
