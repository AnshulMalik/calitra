import { type NextRequest } from "next/server";
import QRCode from "qrcode";
import { createClient } from "@/lib/supabase/server";
import { apiError, requireAdmin } from "@/lib/api";
import { qrUrl } from "@/lib/qr";

/** FR-2.5 QR code as PNG (default) or SVG. ?download=1 sets a filename. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/admin/equipment/[id]/qr">) {
  const g = await requireAdmin();
  if (!g.ok) return g.response;
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: eq } = await supabase.from("equipment").select("code, qr_token").eq("id", id).maybeSingle();
  if (!eq) return apiError("NOT_FOUND", 404);

  const url = qrUrl(eq.qr_token, request.nextUrl.origin);
  const format = request.nextUrl.searchParams.get("format") === "svg" ? "svg" : "png";
  const disposition = request.nextUrl.searchParams.get("download")
    ? `attachment; filename="qr-${eq.code.replace(/[^\w-]/g, "_")}.${format}"`
    : "inline";
  const headers = { "Content-Disposition": disposition, "Cache-Control": "private, no-store" };

  if (format === "svg") {
    const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
    return new Response(svg, { headers: { ...headers, "Content-Type": "image/svg+xml" } });
  }
  const png = await QRCode.toBuffer(url, { type: "png", width: 1024, margin: 2, errorCorrectionLevel: "M" });
  return new Response(new Uint8Array(png), { headers: { ...headers, "Content-Type": "image/png" } });
}
