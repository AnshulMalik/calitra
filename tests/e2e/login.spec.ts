import { expect, test } from "@playwright/test";
import { MEMBER_EMAIL_FLOW as MEMBER_EN, equipment, setLanguage } from "./helpers";

const MAILPIT = "http://127.0.0.1:54324/api/v1";

/** The real flow: form → magic-link email (local Mailpit) → link → back where you started (FR-1.1, FR-7.2). */
test("signs in by emailed magic link and returns to the scanned instrument", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough");
  await setLanguage(MEMBER_EN, "en");
  const { qr_token } = await equipment("SEM");
  await request.delete(`${MAILPIT}/messages`);

  await page.goto(`/q/${qr_token}`);
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.getByLabel(/University email|大学のメールアドレス/).fill(MEMBER_EN);
  await page.getByRole("button", { name: /Email me a sign-in link|ログインリンクをメールで受け取る/ }).click();
  await expect(page.getByRole("status")).toBeVisible();

  let html = "";
  await expect(async () => {
    const list = await (await request.get(`${MAILPIT}/messages`)).json();
    const msg = list.messages.find((m: { To: { Address: string }[] }) => m.To.some((t) => t.Address === MEMBER_EN));
    expect(msg).toBeTruthy();
    html = (await (await request.get(`${MAILPIT}/message/${msg.ID}`)).json()).HTML;
  }).toPass({ timeout: 10_000 });

  const href = html.match(/href="([^"]+auth\/confirm[^"]+)"/)?.[1]?.replaceAll("&amp;", "&");
  expect(href).toBeTruthy();
  await page.context().clearCookies(); // the link must work in a fresh browser (mail app → Safari)
  await page.goto(href!);
  await expect(page).toHaveURL(new RegExp(`/q/${qr_token}$`));

  // A used link can't be replayed.
  await page.context().clearCookies();
  await page.goto(href!);
  await expect(page).toHaveURL(/\/login\?.*error=expired/);
});

test("unknown emails get the same response and no email (no self-signup)", async ({ request }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough");
  await request.delete(`${MAILPIT}/messages`);
  const res = await request.post("/api/auth/login", { data: { email: "stranger@example.com" } });
  expect(await res.json()).toEqual({ ok: true });
  await new Promise((r) => setTimeout(r, 1500));
  expect((await (await request.get(`${MAILPIT}/messages`)).json()).total).toBe(0);
});
