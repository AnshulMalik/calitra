import { expect, type APIRequestContext, type Page } from "@playwright/test";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

// Tests use their own seeded accounts, so generating sign-in links here never
// invalidates a link someone is using to demo the app (Supabase keeps only the
// latest link per user). Demo accounts: m.suzuki, e.carter, y.yamamoto.
export const MEMBER_JA = "s.takahashi@mse.hokuto-u.ac.jp";
export const MEMBER_EN = "p.nair@mse.hokuto-u.ac.jp";
export const ADMIN = "t.hayashi@mse.hokuto-u.ac.jp";
/** Used only by the real email sign-in test (one email per user per minute). */
export const MEMBER_EMAIL_FLOW = "w.zhang@mse.hokuto-u.ac.jp";

export async function sql<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params: unknown[] = []) {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    return (await c.query<T>(text, params)).rows;
  } finally {
    await c.end();
  }
}

/** One-time sign-in URL for a seeded user (no email needed). */
export async function loginUrl(email: string, next = "/"): Promise<string> {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const q = new URLSearchParams({ next, token_hash: data.properties.hashed_token, type: "magiclink" });
  return `/auth/confirm?${q}`;
}

export async function signIn(page: Page, email: string, next = "/") {
  await page.goto(await loginUrl(email, next));
  await expect(page).not.toHaveURL(/\/login/);
}

/** An API request context signed in as `email` (cookies from the magic-link redirect). */
export async function apiAs(request: APIRequestContext, email: string) {
  const res = await request.get(await loginUrl(email), { maxRedirects: 0 });
  expect(res.status()).toBe(307);
  return request;
}

export async function setLanguage(email: string, lang: "en" | "ja") {
  await sql("update public.users set preferred_language = $1 where email = $2", [lang, email]);
}

export async function equipment(code: string) {
  const [row] = await sql<{ id: string; qr_token: string }>("select id, qr_token from public.equipment where code = $1", [code]);
  return row;
}

/** Remove bookings a test created (by user, after a point in time). */
export async function deleteBookingsSince(email: string, since: Date) {
  await sql(
    "delete from public.bookings where created_at >= $1 and user_id = (select id from public.users where email = $2)",
    [since, email],
  );
}
