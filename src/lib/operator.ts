import "server-only";
import { createClient } from "./supabase/server";

/**
 * Calitra operators (the people running the product, not lab admins) are the
 * sign-in emails listed in CALITRA_OPERATORS (comma-separated). They see every
 * lab on /operator. Lab data still never leaks between labs: operator views use
 * only lab-level counts and admin contacts.
 */
export async function getOperatorEmail(): Promise<string | null> {
  const allowed = (process.env.CALITRA_OPERATORS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!allowed.length) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims?.email === "string" ? data.claims.email.toLowerCase() : null;
  return email && allowed.includes(email) ? email : null;
}
