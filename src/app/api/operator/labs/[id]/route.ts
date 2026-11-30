import { NextResponse, type NextRequest } from "next/server";
import { apiError, readJson } from "@/lib/api";
import { getOperatorEmail } from "@/lib/operator";
import { createAdminClient } from "@/lib/supabase/admin";

/** Operator: disable or re-enable a lab. Disabled labs keep their data; members are locked out. */
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/operator/labs/[id]">) {
  if (!(await getOperatorEmail())) return apiError("FORBIDDEN", 403);
  const { id } = await ctx.params;
  const b = await readJson<{ is_active?: boolean }>(request);
  if (typeof b?.is_active !== "boolean") return apiError("VALIDATION", 422);
  const { data, error } = await createAdminClient().from("labs").update({ is_active: b.is_active }).eq("id", id).select("id, is_active").maybeSingle();
  if (error) return apiError("UNKNOWN", 500);
  if (!data) return apiError("NOT_FOUND", 404);
  return NextResponse.json({ lab: data });
}
