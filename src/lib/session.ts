import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { getOperatorEmail } from "./operator";
import type { AppUser, Lab } from "./types";

export type Session = { user: AppUser; lab: Lab };

/**
 * The signed-in, active app user and their lab, or null.
 * Deactivated users (FR-1.2) resolve to null: RLS hides every row from them.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) return null;
  const { data: user } = await supabase.from("users").select("*").eq("id", uid).eq("is_active", true).maybeSingle();
  if (!user) return null;
  const { data: lab } = await supabase.from("labs").select("*").eq("id", user.lab_id).single();
  if (!lab) return null;
  return { user, lab };
});

/** For pages: the session, or a redirect to sign-in that comes back to `returnTo`. */
export async function requireSession(returnTo?: string): Promise<Session> {
  const s = await getSession();
  if (!s) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    if (data?.claims?.sub) {
      // An operator without a lab of their own goes to the operator console.
      if (await getOperatorEmail()) redirect("/operator");
      // Signed in but not an active user: deactivated.
      redirect("/auth/signout?reason=inactive");
    }
    redirect(returnTo ? `/login?next=${encodeURIComponent(returnTo)}` : "/login");
  }
  return s;
}

export async function requireAdminPage(): Promise<Session> {
  const s = await requireSession();
  if (s.user.role !== "admin") redirect("/");
  return s;
}
