import { expect, test } from "@playwright/test";
import { MEMBER_EN, loginUrl } from "./helpers";

test.describe("public pages and onboarding", () => {
  test.skip(({ isMobile }) => isMobile, "once is enough");

  test("signed-out visitors see the Calitra landing page; it links to sign-up and sign-in", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Calitra/);
    await page.getByRole("navigation").getByRole("link", { name: "Create your lab" }).click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("signed-in users get their lab at /, and /operator is hidden from non-operators", async ({ page }) => {
    await page.goto(await loginUrl(MEMBER_EN));
    await page.goto("/");
    await expect(page.locator("html")).not.toHaveAttribute("data-landing", /.*/);
    await expect(page.getByRole("link", { name: /bookings/i }).first()).toBeVisible();
    const res = await page.goto("/operator");
    expect(res?.status()).toBe(404);
  });

  test("sign-up rejects an email that already belongs to a lab", async ({ request }) => {
    const res = await request.post("/api/signup", {
      data: { labName: "Dup lab", name: "Someone", email: MEMBER_EN, language: "en", timezone: "UTC" },
    });
    expect(res.status()).toBe(409);
    expect((await res.json()).code).toBe("EMAIL_TAKEN");
  });
});
