import { expect, request as pwRequest, test } from "@playwright/test";
import { ADMIN, MEMBER_EN, MEMBER_JA, deleteBookingsSince, equipment, loginUrl, setLanguage, sql } from "./helpers";
import { addDays, dayKey, zonedToUtc } from "../../src/lib/time";

test.describe("API authorization and conflicts", () => {
  test.skip(({ isMobile }) => isMobile, "API tests run once (desktop project)");

  test("a member calling an admin-only endpoint gets 403 (FR-1.3)", async ({ baseURL }) => {
    const ctx = await pwRequest.newContext({ baseURL });
    await ctx.get(await loginUrl(MEMBER_JA), { maxRedirects: 0 });
    for (const [method, url] of [
      ["post", "/api/admin/equipment"],
      ["post", "/api/admin/users"],
      ["patch", "/api/admin/users/00000000-0000-0000-0000-000000000000"],
    ] as const) {
      const res = await ctx[method](url, { data: { code: "X", name_en: "X", email: "x@example.com", name: "X" } });
      expect(res.status(), `${method} ${url}`).toBe(403);
      expect(await res.json()).toEqual({ code: "FORBIDDEN" });
    }
    const admin = await pwRequest.newContext({ baseURL });
    await admin.get(await loginUrl(ADMIN), { maxRedirects: 0 });
    expect((await admin.get(`/api/admin/equipment/${(await equipment("SEM")).id}/qr`)).status()).toBe(200);
  });

  test("two simultaneous requests for one slot: exactly one booking (NFR-7)", async ({ baseURL }) => {
    const since = new Date();
    const a = await pwRequest.newContext({ baseURL });
    const b = await pwRequest.newContext({ baseURL });
    await a.get(await loginUrl(MEMBER_JA), { maxRedirects: 0 });
    await b.get(await loginUrl(MEMBER_EN), { maxRedirects: 0 });
    const { id } = await equipment("XRD");
    const day = addDays(dayKey(new Date(), "Asia/Tokyo"), 8);
    try {
      for (let round = 0; round < 10; round++) {
        const s = 8 * 60 + round * 60;
        const body = { equipmentId: id, start: zonedToUtc(day, s, "Asia/Tokyo").toISOString(), end: zonedToUtc(day, s + 60, "Asia/Tokyo").toISOString() };
        const [r1, r2] = await Promise.all([a.post("/api/bookings", { data: body }), b.post("/api/bookings", { data: body })]);
        expect([r1.status(), r2.status()].sort(), `round ${round}`).toEqual([201, 409]);
        const loser = r1.status() === 409 ? r1 : r2;
        expect(await loser.json()).toEqual({ code: "BOOKING_CONFLICT" });
      }
    } finally {
      await deleteBookingsSince(MEMBER_JA, since);
      await deleteBookingsSince(MEMBER_EN, since);
    }
  });

  test("rule violations come back as translatable codes (FR-4.3, I18N-12)", async ({ baseURL }) => {
    const ctx = await pwRequest.newContext({ baseURL });
    await ctx.get(await loginUrl(MEMBER_EN), { maxRedirects: 0 });
    const { id } = await equipment("XRD");
    const day = addDays(dayKey(new Date(), "Asia/Tokyo"), 8);
    const at = (m: number) => zonedToUtc(day, m, "Asia/Tokyo").toISOString();
    const res = await ctx.post("/api/bookings", { data: { equipmentId: id, start: at(600), end: at(600 + 240) } });
    expect(res.status()).toBe(422);
    expect(await res.json()).toEqual({ code: "BOOKING_TOO_LONG" });
  });
});

test.describe("booking notes follow the viewer's language", () => {
  test.skip(({ isMobile }) => isMobile, "API tests run once (desktop project)");

  test("the author sees their note in their current language, and an unchanged save keeps the original", async ({ baseURL }) => {
    const email = "s.takahashi@mse.hokuto-u.ac.jp";
    const since = new Date();
    await setLanguage(email, "ja");
    const ctx = await pwRequest.newContext({ baseURL });
    await ctx.get(await loginUrl(email), { maxRedirects: 0 });
    const { id: eq } = await equipment("XRD");
    const day = addDays(dayKey(new Date(), "Asia/Tokyo"), 9);
    const at = (m: number) => zonedToUtc(day, m, "Asia/Tokyo").toISOString();
    try {
      const created = await ctx.post("/api/bookings", { data: { equipmentId: eq, start: at(600), end: at(660), purpose: "粉末試料の測定" } });
      expect(created.status()).toBe(201);
      const bookingId = (await created.json()).booking.id;
      const [row] = await sql<{ purpose_i18n: Record<string, string> }>("select purpose_i18n from public.bookings where id = $1", [bookingId]);
      test.skip(!row.purpose_i18n.en, "translation service not configured");

      await setLanguage(email, "en");
      const sched = await (await ctx.get(`/api/equipment/${eq}/schedule?from=${day}&days=1`)).json();
      const mine = sched.bookings.find((b: { id: string }) => b.id === bookingId);
      expect(mine.purpose).toBe(row.purpose_i18n.en); // English now, not the Japanese original

      const saved = await ctx.patch(`/api/bookings/${bookingId}`, { data: { start: at(600), end: at(690), purpose: mine.purpose } });
      expect(saved.status()).toBe(200);
      const [after] = await sql<{ purpose_note: string; purpose_lang: string }>("select purpose_note, purpose_lang from public.bookings where id = $1", [bookingId]);
      expect(after).toEqual({ purpose_note: "粉末試料の測定", purpose_lang: "ja" });
    } finally {
      await setLanguage(email, "ja");
      await deleteBookingsSince(email, since);
    }
  });
});
