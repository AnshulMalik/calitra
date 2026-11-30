import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { ADMIN, MEMBER_EN, MEMBER_JA, equipment, loginUrl, setLanguage, sql } from "./helpers";

/** NFR-3: WCAG 2.1 AA on the main screens, both languages. */
async function audit(page: import("@playwright/test").Page, label: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .exclude("nextjs-portal") // dev-only overlay
    .exclude(".plate") // decorative, aria-hidden misregistration plates of the login headline
    .analyze();
  const summary = violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(summary, label).toEqual([]);
}

test("login is accessible", async ({ page }) => {
  await page.goto("/login");
  await audit(page, "/login");
});

for (const [lang, email] of [["en", MEMBER_EN], ["ja", MEMBER_JA]] as const) {
  test(`member screens are accessible (${lang})`, async ({ page }) => {
    await setLanguage(email, lang);
    const sem = await equipment("SEM");
    await page.goto(await loginUrl(email));
    for (const url of ["/", `/equipment/${sem.id}`, `/equipment/${sem.id}?view=week`, `/q/${sem.qr_token}`, "/bookings", "/scan"]) {
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      await audit(page, url);
    }
  });
}

test("admin screens are accessible", async ({ page }) => {
  const sem = await equipment("SEM");
  await page.goto(await loginUrl(ADMIN));
  const users = await sql<{ id: string }>("select id from public.users where email = $1", [MEMBER_EN]);
  for (const url of [
    "/admin/equipment", "/admin/users", `/admin/equipment/${sem.id}/qr`,
    "/admin/reports", `/admin/reports/equipment/${sem.id}`, `/admin/reports/members/${users[0].id}`,
  ]) {
    await page.goto(url);
    await page.waitForLoadState("networkidle");
    await audit(page, url);
  }
});
