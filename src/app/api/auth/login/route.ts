import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/content";
import { readJson } from "@/lib/api";
import { getLocale } from "next-intl/server";
import { operatorEmails } from "@/lib/operator";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Sends a magic link. No self-signup (FR-1.1): unknown emails get the same
 * response as known ones, so the form doesn't reveal who is registered.
 */
export async function POST(request: NextRequest) {
  const body = await readJson<{ email?: string; next?: string }>(request);
  const email = body?.email?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ code: "VALIDATION" }, { status: 422 });
  }
  const origin = process.env.APP_URL ?? request.nextUrl.origin;
  const confirm = new URL("/auth/confirm", origin);
  confirm.searchParams.set("next", safeNext(body?.next));

  // Operators need not belong to a lab: their sign-in account is created on first use.
  if (operatorEmails().includes(email)) {
    const { error: createError } = await createAdminClient().auth.admin.createUser({
      email, email_confirm: true, user_metadata: { lang: await getLocale() },
    });
    if (createError && createError.code !== "email_exists") console.error("operator createUser failed", createError.code, createError.message);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: confirm.toString() },
  });
  if (error && error.status === 429) return NextResponse.json({ code: "RATE_LIMITED" }, { status: 429 });
  // Unknown emails fail with otp_disabled / signups not allowed: expected, and not revealed to the caller.
  // Anything else (provider disabled, SMTP failure) is a real problem: log it.
  if (error && error.code !== "otp_disabled" && error.code !== "signup_disabled" && error.code !== "user_not_found") {
    console.error("signInWithOtp failed", error.code, error.message);
  }
  return NextResponse.json({ ok: true });
}
