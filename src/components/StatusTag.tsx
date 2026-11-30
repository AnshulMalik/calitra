import { useLocale, useTranslations } from "next-intl";
import { CheckCircle, HourglassMedium, Wrench } from "@phosphor-icons/react/ssr";
import type { StatusView } from "@/lib/availability";
import { dayKey, formatDate, formatTime, type Locale } from "@/lib/time";

/**
 * FR-3.1 / FR-3.4 status: always icon + text + tint, never color alone.
 * `sub` adds the secondary line (who is using it / free until / maintenance end).
 */
export function StatusTag({ status, tz, byName, nextFree, showSub = true, size = "md" }: {
  status: StatusView; tz: string; byName?: string; nextFree?: string; showSub?: boolean; size?: "md" | "lg";
}) {
  const t = useTranslations("status");
  const locale = useLocale() as Locale;
  const iconSize = size === "lg" ? 18 : 15;
  const fontSize = size === "lg" ? 15 : 13;

  let tag: React.ReactNode;
  let sub: string | undefined;
  let sub2: string | undefined;
  if (status.kind === "maintenance") {
    tag = (
      <span className="tag tag-neutral" style={{ fontSize }}>
        <Wrench weight="duotone" size={iconSize} aria-hidden />
        {t("maint")}
      </span>
    );
    sub = status.until ? t("maintUntil", { d: formatDate(new Date(status.until), locale, tz) }) : undefined;
  } else if (status.kind === "inuse") {
    tag = (
      <span className="tag tag-accent-2" style={{ fontSize }}>
        <HourglassMedium weight="duotone" size={iconSize} aria-hidden />
        {t("inUseUntil", { t: formatTime(new Date(status.until!), tz) })}
      </span>
    );
    sub = byName;
    if (nextFree) {
      const d = new Date(nextFree);
      const sameDay = dayKey(d, tz) === dayKey(new Date(), tz);
      const when = sameDay ? formatTime(d, tz) : `${formatDate(d, locale, tz)} ${formatTime(d, tz)}`;
      sub2 = t("nextFree", { t: when });
    }
  } else {
    tag = (
      <span className="tag tag-accent" style={{ fontSize }}>
        <CheckCircle weight="duotone" size={iconSize} aria-hidden />
        {t("available")}
      </span>
    );
    sub = status.freeUntil ? t("freeUntil", { t: formatTime(new Date(status.freeUntil), tz) }) : t("freeRest");
  }

  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: "4px 10px" }}>
      {tag}
      {showSub && sub && <span style={{ fontSize, color: "var(--muted)" }}>{sub}</span>}
      {showSub && sub2 && <span style={{ fontSize, color: "var(--muted)" }}>{sub2}</span>}
    </span>
  );
}
