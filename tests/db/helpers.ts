import pg from "pg";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { addDays, dayKey, zonedToUtc } from "@/lib/time";

export const TZ = "Asia/Tokyo";
const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;

export function adminClient() {
  return createClient<Database>(url(), process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** A Supabase client signed in as a seeded user (via a generated magic link, no email). */
export async function signInAs(email: string): Promise<SupabaseClient<Database>> {
  const { data, error } = await adminClient().auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const c = createClient<Database>(url(), process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: vErr } = await c.auth.verifyOtp({ type: "magiclink", token_hash: data.properties.hashed_token });
  if (vErr) throw vErr;
  return c;
}

export async function sql<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params: unknown[] = []) {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    return (await c.query<T>(text, params)).rows;
  } finally {
    await c.end();
  }
}

/** Runs one statement with triggers disabled (to seed rows the rules would reject, e.g. already started). */
export async function sqlNoTriggers<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params: unknown[] = []) {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query("set session_replication_role = 'replica'");
    return (await c.query<T>(text, params)).rows;
  } finally {
    await c.end();
  }
}

/** Lab-local wall time `days` from today. */
export function at(days: number, minutes: number): Date {
  return zonedToUtc(addDays(dayKey(new Date(), TZ), days), minutes, TZ);
}

export const range = (s: Date, e: Date) => `[${s.toISOString()},${e.toISOString()})`;

export async function equipmentId(code: string): Promise<string> {
  const [r] = await sql<{ id: string }>("select id from public.equipment where code = $1", [code]);
  return r.id;
}
export async function userId(email: string): Promise<string> {
  const [r] = await sql<{ id: string }>("select id from public.users where email = $1", [email]);
  return r.id;
}

export const TEST_NOTE = "__test__";
export async function cleanup() {
  await sql("delete from public.bookings where purpose_note = $1", [TEST_NOTE]);
}
