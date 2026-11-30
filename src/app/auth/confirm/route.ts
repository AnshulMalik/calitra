import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/content";

/**
 * Magic-link landing. Uses token_hash + verifyOtp (not PKCE), so the link
 * works even when the phone's mail app opens it in a different browser.
 * Returns the user to the page they started from, e.g. a QR landing page (FR-7.2).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = (searchParams.get("type") ?? "email") as EmailOtpType;
  const next = safeNext(searchParams.get("next"));

  if (tokenHash) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(next, request.url));
  }
  const url = new URL("/login", request.url);
  url.searchParams.set("error", "expired");
  if (next !== "/") url.searchParams.set("next", next);
  return NextResponse.redirect(url);
}
