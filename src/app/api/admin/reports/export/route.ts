import { type NextRequest } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { requireAdmin } from "@/lib/api";
import { reportFor } from "@/lib/reports-data";
import { zonedParts, type Locale } from "@/lib/time";

/** A CSV cell: quoted when it holds a comma, quote or line break; formulas neutralised for spreadsheets. */
function cell(v: string | number): string {
  let s = String(v);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Reports · CSV of the bookings behind the report on screen: the whole lab, or
 * ?equipment=<id>, or ?member=<id>, for the same ?p=&d= period. One row per
 * booking that starts in the period, in the admin's language and the lab's time.
 */
export async function GET(request: NextRequest) {
  const g = await requireAdmin();
  if (!g.ok) return g.response;
  const sp = Object.fromEntries(request.nextUrl.searchParams);
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("rep");
  const scope = { equipmentId: sp.equipment || undefined, userId: sp.member || undefined };
  const { report, period, eqById, userById, tz } = await reportFor(g.session, sp, locale, scope);

  const local = (d: Date) => {
    const p = zonedParts(d, tz);
    const pad = (n: number) => String(n).padStart(2, "0");
    return [`${p.y}-${pad(p.m)}-${pad(p.d)}`, `${pad(p.h)}:${pad(p.mi)}`];
  };
  const status = { done: t("stDone"), upcoming: t("stUpcoming"), now: t("stNow"), cancelled: t("stCancelled") };
  const lines = [
    [t("csvDate"), t("csvStart"), t("csvEnd"), t("csvHours"), t("csvCode"), t("csvInstrument"), t("csvMember"), t("csvEmail"), t("csvStatus"), t("csvNote")],
    ...[...report.list].reverse().map((b) => {
      const e = eqById.get(b.equipmentId);
      const u = userById.get(b.userId);
      const [d0, t0] = local(b.start);
      const [d1, t1] = local(b.end);
      return [d0, t0, d1 === d0 ? t1 : `${d1} ${t1}`, ((b.end.getTime() - b.start.getTime()) / 3_600_000).toFixed(2),
        e?.code ?? "", e?.name ?? "", u?.name ?? "", u?.email ?? "", status[b.state], b.purpose ?? ""];
    }),
  ];
  // A byte-order mark so Excel reads the UTF-8 (Japanese names, notes) correctly.
  const csv = "﻿" + lines.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
  const what = scope.equipmentId ? eqById.get(scope.equipmentId)?.code : scope.userId ? userById.get(scope.userId)?.name : "lab";
  const name = `calitra-${(what ?? "report").replace(/[^\w-]+/g, "_")}-${period.startKey}-${period.kind}.csv`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
