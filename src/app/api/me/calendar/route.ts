import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { apiError, requireUser } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";

const feedUrl = (request: NextRequest, token: string) =>
  `${(process.env.APP_URL ?? request.nextUrl.origin).replace(/\/$/, "")}/cal/${token}.ics`;

/** The signed-in person's calendar feed link, or null if they haven't made one. */
export async function GET(request: NextRequest) {
  const g = await requireUser();
  if (!g.ok) return g.response;
  const supabase = await createClient();
  const { data } = await supabase.from("calendar_feeds").select("token").eq("user_id", g.session.user.id).maybeSingle();
  return NextResponse.json({ url: data ? feedUrl(request, data.token) : null });
}

/** Creates the link, or replaces it with a new one (the old link stops working). */
export async function POST(request: NextRequest) {
  const g = await requireUser();
  if (!g.ok) return g.response;
  const token = randomBytes(24).toString("base64url"); // 32 characters
  const supabase = await createClient();
  const { error } = await supabase.from("calendar_feeds").upsert({ user_id: g.session.user.id, token, created_at: new Date().toISOString() });
  if (error) {
    console.error("calendar feed create failed", error);
    return apiError("UNKNOWN", 500);
  }
  return NextResponse.json({ url: feedUrl(request, token) });
}

/** Turns the link off; calendars subscribed to it stop updating. */
export async function DELETE() {
  const g = await requireUser();
  if (!g.ok) return g.response;
  const supabase = await createClient();
  await supabase.from("calendar_feeds").delete().eq("user_id", g.session.user.id);
  return NextResponse.json({ url: null });
}
