// Not a test: screenshots of the QR sticker sizes for review.
import { test } from "@playwright/test";
import { ADMIN, equipment, loginUrl, setLanguage } from "./helpers";
test.use({ viewport: { width: 1280, height: 1000 } });
test("qr", async ({ page }) => {
  const out = process.env.SHOTS_DIR!;
  await setLanguage(ADMIN, "en");
  const sem = await equipment("SEM");
  await page.goto(await loginUrl(ADMIN));
  await page.goto(`/admin/equipment/${sem.id}/qr`);
  await page.waitForTimeout(800);
  for (const [i, name] of ["label", "sheet", "sign"].entries()) {
    await page.getByRole("radio").nth(2 + i).click(); // after the 2 language-switch radios
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/qr-${name}.png`, fullPage: true });
  }
  await setLanguage(ADMIN, "ja");
});
