import { NextResponse, type NextRequest } from "next/server";
import { apiError, readJson } from "@/lib/api";
import { createLabWithAdmin } from "@/lib/labs";

type Body = { labName?: string; timezone?: string; language?: string; name?: string; email?: string; website?: string };

/** Self-serve lab sign-up: creates the lab and its first admin, and emails a sign-in link. */
export async function POST(request: NextRequest) {
  const b = await readJson<Body>(request);
  if (!b) return apiError("VALIDATION", 422);
  // Honeypot: real people never fill the hidden "website" field.
  if (b.website) return NextResponse.json({ ok: true });
  const result = await createLabWithAdmin(
    {
      labName: b.labName ?? "",
      timezone: b.timezone ?? "",
      language: b.language ?? "",
      adminName: b.name ?? "",
      adminEmail: b.email ?? "",
      via: "signup",
    },
    request.nextUrl.origin,
  );
  if (!result.ok) return apiError(result.code, result.code === "EMAIL_TAKEN" ? 409 : result.code === "VALIDATION" ? 422 : 500, { fields: result.fields });
  return NextResponse.json({ ok: true }, { status: 201 });
}
