// Not a test: captures screenshots of every screen for visual review.
// Run: npx playwright test --config tests/e2e/shots.config.ts
import { test } from "@playwright/test";
import { ADMIN, MEMBER_EN, MEMBER_JA, equipment, loginUrl } from "./helpers";

const OUT = process.env.SHOTS_DIR ?? "test-results/shots";
test("capture", async ({ page }, info) => {
  const p = info.project.name;
  const sem = await equipment("SEM");
  const icp = await equipment("ICP-OES");
  await page.goto("/login");
  await page.screenshot({ path: `${OUT}/${p}-01-login.png`, fullPage: true });
  for (const [who, email] of [["ja", MEMBER_JA], ["en", MEMBER_EN]] as const) {
    await page.context().clearCookies();
    await page.goto(await loginUrl(email));
    for (const [name, url] of [
      ["02-dashboard", "/"],
      ["03-detail", `/equipment/${sem.id}`],
      ["04-sheet", `/equipment/${sem.id}?book=next`],
      ["05-bookings", "/bookings"],
      ["08-qr", `/q/${sem.qr_token}`],
      ["08-qr-maint", `/q/${icp.qr_token}`],
    ]) {
      await page.goto(url);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${OUT}/${p}-${name}-${who}.png`, fullPage: true });
    }
  }
  await page.context().clearCookies();
  await page.goto(await loginUrl(ADMIN));
  for (const [name, url] of [["06-admin-eq", "/admin/equipment"], ["07-admin-users", "/admin/users"], ["06b-qr-print", `/admin/equipment/${sem.id}/qr`]]) {
    await page.goto(url);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/${p}-${name}.png`, fullPage: true });
  }
});
