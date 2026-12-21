import type { Page } from "@playwright/test";

import { expect, openAs, test } from "./support";

/** How much of the map is painted in the critical zone's red. */
async function redPixels(page: Page): Promise<number> {
  const png = await page.getByLabel("Live site map").screenshot();
  return page.evaluate(
    async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height);
      const g = canvas.getContext("2d");
      if (!g) throw new Error("2D canvas unavailable");
      g.drawImage(image, 0, 0);
      const { data } = g.getImageData(0, 0, image.width, image.height);
      let red = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [r = 0, green = 0, b = 0] = data.subarray(i, i + 3);
        if (r > 220 && green < 90 && b < 90) red += 1;
      }
      return red;
    },
    `data:image/png;base64,${png.toString("base64")}`,
  );
}

// The production build once shipped without a usable MapLibre worker: the page looked
// fine, zone names included, but no zone was drawn. Unit tests and the dev server
// cannot see that.
test("the map's worker starts and the zones are drawn", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /worker/i.test(m.text())) problems.push(m.text());
  });
  const worker = page.waitForResponse(/maplibre-gl-worker[^/]*\.mjs$/);
  await openAs(page, "operator");

  const response = await worker;
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toMatch(/^(text|application)\/javascript/);

  const map = page.getByLabel("Live site map");
  for (const zone of ["Outer Warning Band", "Inner Compound", /^Armoury/]) {
    await expect(map.getByText(zone)).toBeVisible();
  }
  // The compound's outline is about 1,000 red pixels; its name and the legend are under 200.
  await expect.poll(() => redPixels(page)).toBeGreaterThan(600);
  expect(problems).toEqual([]);
});
