import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { apiError, dbError, requireAdmin } from "@/lib/api";

const MAX_BYTES = 4 * 1024 * 1024; // keep under the 4.5 MB function body limit
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Upload or replace an instrument photo (multipart field "file"). */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/admin/equipment/[id]/photo">) {
  const g = await requireAdmin();
  if (!g.ok) return g.response;
  const { id } = await ctx.params;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !TYPES[file.type] || file.size > MAX_BYTES) return apiError("VALIDATION", 422);

  const supabase = await createClient();
  const path = `${g.session.lab.id}/${id}-${Date.now()}.${TYPES[file.type]}`;
  const { error: upErr } = await supabase.storage
    .from("equipment-photos")
    // The path is unique, so no upsert: upsert also needs a SELECT policy on storage.objects, which RLS doesn't grant.
    .upload(path, file, { contentType: file.type, upsert: false });
  if (upErr) {
    console.error("photo upload failed", upErr);
    return apiError("UNKNOWN", 500);
  }
  const { data: pub } = supabase.storage.from("equipment-photos").getPublicUrl(path);
  const { data, error } = await supabase.from("equipment").update({ photo_url: pub.publicUrl }).eq("id", id).select("photo_url").maybeSingle();
  if (error) return dbError(error);
  if (!data) return apiError("NOT_FOUND", 404);
  return NextResponse.json({ photo_url: data.photo_url });
}
