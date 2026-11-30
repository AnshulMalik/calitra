import { expect, test } from "@playwright/test";
import { ADMIN, MEMBER_EN, equipment, loginUrl, setLanguage } from "./helpers";

/**
 * Product rule: each person sees ONE language, their own. Viewing in English,
 * no page may show kana or kanji, except the language switcher (each option is
 * labelled in its own language on purpose) and the printed QR label (a shared
 * physical sticker).
 */
const JAPANESE = /[぀-ヿ㐀-䶿一-鿿ｦ-ﾟ]/;

async function visibleTextWithoutSwitcher(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const clone = document.body.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[role="radiogroup"] [lang], select option[lang], nextjs-portal, script, style').forEach((n) => n.remove());
    return clone.innerText;
  });
}

test("an English user sees no Japanese anywhere", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough");
  for (const email of [MEMBER_EN, ADMIN]) await setLanguage(email, "en");
  const sem = await equipment("SEM");
  const pages = ["/", `/equipment/${sem.id}`, `/equipment/${sem.id}?view=day`, `/q/${sem.qr_token}`, "/bookings", "/scan"];
  try {
    await page.goto(await loginUrl(MEMBER_EN));
    for (const url of pages) {
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      const text = await visibleTextWithoutSwitcher(page);
      expect(text.match(new RegExp(`.{0,30}${JAPANESE.source}.{0,30}`))?.[0] ?? null, url).toBeNull();
    }
    await page.context().clearCookies();
    await page.goto(await loginUrl(ADMIN));
    for (const url of ["/admin/equipment", "/admin/users"]) {
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      const text = await visibleTextWithoutSwitcher(page);
      expect(text.match(new RegExp(`.{0,30}${JAPANESE.source}.{0,30}`))?.[0] ?? null, url).toBeNull();
    }
  } finally {
    await setLanguage(ADMIN, "ja");
  }
});
