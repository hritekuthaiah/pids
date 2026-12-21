import type { APIRequestContext } from "@playwright/test";

import { SITE_ID, bearer, expect, openAs, test } from "./support";

interface Alert {
  id: string;
  status: string;
  max_level: string;
  entity_class: string;
  assessment: { flags: string[] };
}

const isIntruder = (a: Alert) =>
  a.status === "open" &&
  a.max_level === "critical" &&
  a.entity_class === "person" &&
  !a.assessment.flags.includes("AUTHORIZED_TAG");

/** Resolve every active alert that `keep` does not want; returns the ones kept. */
async function closeAlerts(api: APIRequestContext, keep: (a: Alert) => boolean): Promise<Alert[]> {
  const headers = bearer("operator");
  const active = await api.get("/api/v1/alerts", {
    headers,
    params: `site_id=${SITE_ID}&status=open&status=acknowledged&limit=500`,
  });
  const alerts = (await active.json()) as Alert[];
  for (const { id } of alerts.filter((a) => !keep(a))) {
    const data = { resolution: "resolved", note: "closed by the UI tests" };
    await api.post(`/api/v1/alerts/${id}/resolve`, { headers, data });
  }
  return alerts.filter(keep);
}

// Real time only: the simulated intruder takes about two minutes to walk in, and the
// limit leaves room for the next scenario should the first one not end in a breach.
test("a breach raises the banner, is acknowledged and reaches the log", async ({
  page,
  request,
}) => {
  test.setTimeout(360_000);
  await closeAlerts(request, () => false);
  await openAs(page, "operator");
  const queue = page.getByRole("list", { name: "Active alerts" });
  const banner = page.getByRole("alert").filter({ hasText: "CRITICAL BREACH" });
  await expect(queue).toBeVisible();

  // Restarting the simulator makes tagged patrols jump, which is rightly critical (a
  // spoofed badge) but not the breach this test is about: close those as they come.
  await expect
    .poll(
      async () => {
        const keep = (a: Alert) => a.max_level !== "critical" || isIntruder(a);
        return (await closeAlerts(request, keep)).some(isIntruder);
      },
      { timeout: 330_000, intervals: [1000] },
    )
    .toBe(true);
  await expect(banner).toContainText("Person in");

  const acknowledged = page.waitForResponse(/\/api\/v1\/alerts\/.+\/acknowledge$/);
  await banner.getByRole("button", { name: "Acknowledge" }).click();
  expect((await acknowledged).status()).toBe(200);
  await expect(queue.getByText("Acknowledged")).toBeVisible();

  await page.getByRole("link", { name: "Alert log" }).click();
  await expect(page.getByRole("heading", { name: "Alert log" })).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "Critical" }).first();
  await expect(row).toContainText("person");
  await expect(row).toContainText("acknowledged");
});
