import { expect, test } from "@playwright/test";
import { MEMBER_EN, MEMBER_JA, deleteBookingsSince, equipment, loginUrl, setLanguage } from "./helpers";

const cases = [
  { lang: "en" as const, email: MEMBER_EN, book: /^(Book now|Book next slot)/, confirm: /^Book( |$)/, done: "Booked" },
  { lang: "ja" as const, email: MEMBER_JA, book: /^(今すぐ予約|次の枠を予約)/, confirm: /^予約する/, done: "予約しました" },
];

for (const c of cases) {
  test.describe(`QR → book (${c.lang})`, () => {
    test.beforeEach(async () => setLanguage(c.email, c.lang));

    test("a signed-out scan comes back to the QR page after sign-in (FR-7.2)", async ({ page }) => {
      const { qr_token } = await equipment("MF-1");
      await page.goto(`/q/${qr_token}`);
      await expect(page).toHaveURL(new RegExp(`/login\\?next=%2Fq%2F${qr_token}`));
      await page.goto(await loginUrl(c.email, `/q/${qr_token}`));
      await expect(page).toHaveURL(new RegExp(`/q/${qr_token}$`));
      await expect(page.locator("html")).toHaveAttribute("lang", c.lang);
    });

    test("books the next slot in ≤ 3 taps and under 10 s (FR-4 acceptance)", async ({ page }) => {
      const since = new Date();
      const { qr_token } = await equipment("MF-1"); // muffle furnace: no bookings in the seed
      await page.goto(await loginUrl(c.email, `/q/${qr_token}`));
      await expect(page).toHaveURL(new RegExp(`/q/${qr_token}$`));
      try {
        const t0 = Date.now();
        await page.getByRole("button", { name: c.book }).first().click(); // tap 1
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("button", { name: c.confirm }).click(); // tap 2
        await expect(page.getByText(c.done, { exact: true }).first()).toBeVisible();
        expect(Date.now() - t0).toBeLessThan(10_000);
      } finally {
        await deleteBookingsSince(c.email, since);
      }
    });
  });
}

test("books from the equipment page on a phone (bottom sheet) and on the web (inline panel)", async ({ page }, info) => {
  const since = new Date();
  await setLanguage(MEMBER_EN, "en");
  const { id } = await equipment("MF-1");
  await page.goto(await loginUrl(MEMBER_EN, `/equipment/${id}?book=next`));
  try {
    const sheet = info.project.name === "phone" ? page.getByRole("dialog") : page.getByRole("complementary", { name: "New booking" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: /^Book( |$)/ }).click();
    await expect(page.getByText("Booked", { exact: true }).first()).toBeVisible();
  } finally {
    await deleteBookingsSince(MEMBER_EN, since);
  }
});
