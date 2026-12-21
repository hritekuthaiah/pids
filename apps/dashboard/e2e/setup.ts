import { request, type FullConfig } from "@playwright/test";

import { ACCOUNTS, SITE_ID, passphrase, type Role } from "./support";

/**
 * Sign both roles in once per run and hand the sessions to the tests: the API allows
 * ten sign-ins a minute, and only the sign-in tests need to go through the form.
 */
export default async function setup(config: FullConfig): Promise<void> {
  const api = await request.newContext({ baseURL: config.projects[0]?.use.baseURL });
  for (const role of Object.keys(ACCOUNTS) as Role[]) {
    const res = await api.post("/api/v1/auth/login", {
      data: { email: ACCOUNTS[role].email, password: passphrase(role) },
    });
    if (!res.ok()) throw new Error(`the ${role} could not sign in (${String(res.status())})`);
    process.env[ACCOUNTS[role].session] = await res.text();
  }

  // The tests edit zones and close alerts, so refuse any site but the simulated one.
  const { access_token } = JSON.parse(process.env[ACCOUNTS.admin.session] ?? "{}") as {
    access_token: string;
  };
  const sites = await api.get("/api/v1/sites", {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  const [site] = (await sites.json()) as ({ id: string } | undefined)[];
  if (site?.id !== SITE_ID) {
    throw new Error(`the stack serves ${site?.id ?? "no site"}; these tests need ${SITE_ID}`);
  }
  await api.dispose();
}
