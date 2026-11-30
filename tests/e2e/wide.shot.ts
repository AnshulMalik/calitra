import { test } from "@playwright/test";
import { MEMBER_EN, ADMIN, equipment, loginUrl } from "./helpers";
test.use({ viewport: { width: 1920, height: 1080 } });
test("wide", async ({ page }) => {
  const out = process.env.SHOTS_DIR!;
  const sem = await equipment("SEM");
  await page.goto(await loginUrl(MEMBER_EN));
  for (const [n, u] of [["dash", "/"], ["detail", `/equipment/${sem.id}`], ["bookings", "/bookings"], ["qr", `/q/${sem.qr_token}`]]) {
    await page.goto(u); await page.waitForTimeout(600);
    await page.screenshot({ path: `${out}/wide-${n}.png` });
  }
  await page.context().clearCookies();
  await page.goto(await loginUrl(ADMIN));
  await page.goto("/admin/users"); await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/wide-users.png` });
});
