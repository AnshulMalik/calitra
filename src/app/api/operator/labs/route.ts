import { NextResponse, type NextRequest } from "next/server";
import { apiError, readJson } from "@/lib/api";
import { createLabWithAdmin } from "@/lib/labs";
import { getOperatorEmail } from "@/lib/operator";

/** Operator: create a lab and invite its first admin. */
export async function POST(request: NextRequest) {
  if (!(await getOperatorEmail())) return apiError("FORBIDDEN", 403);
  const b = await readJson<Record<string, string>>(request);
  if (!b) return apiError("VALIDATION", 422);
  const result = await createLabWithAdmin(
    { labName: b.labName ?? "", timezone: b.timezone ?? "", language: b.language ?? "", adminName: b.name ?? "", adminEmail: b.email ?? "", via: "operator" },
    request.nextUrl.origin,
  );
  if (!result.ok) return apiError(result.code, result.code === "EMAIL_TAKEN" ? 409 : result.code === "VALIDATION" ? 422 : 500, { fields: result.fields });
  return NextResponse.json({ labId: result.labId }, { status: 201 });
}
