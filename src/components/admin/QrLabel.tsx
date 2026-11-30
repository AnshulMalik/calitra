"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CaretLeft, Check, DownloadSimple, Printer, Warning } from "@phosphor-icons/react";
import { stickerPng } from "./stickerPng";

type Size = "label" | "sheet" | "sign";

/** One language's text for the sticker. */
export type StickerText = { lang: string; name: string; location: string; lab: string; scan: string };

const MAX_LANGS = 2;

/*
 * Sticker layouts, in print units. With two languages, small stickers stack
 * them (there is no room side by side); larger ones put them side by side.
 */
const CSS = `
.qrl { background: #fff; color: #000; overflow: hidden; break-inside: avoid; font-family: var(--font-body); box-sizing: border-box; }
.qrl img { display: block; width: 100%; height: auto; }
.qrl-muted { color: #3f3f46; }
.qrl-code { font-family: var(--font-heading); font-weight: 700; letter-spacing: 0.01em; }
.qrl-name { font-weight: 600; line-height: 1.15; }
.qrl-langs { display: grid; min-width: 0; }
.qrl-lang { display: flex; flex-direction: column; min-width: 0; }
.qrl-lang > * { overflow: hidden; text-overflow: ellipsis; }

/* Single sticker 62 × 29 mm: QR left, languages stacked right */
.qrl-label { width: 62mm; height: 29mm; padding: 1.5mm 2mm; display: grid; grid-template-columns: 23mm minmax(0, 1fr); gap: 2mm; align-items: center; }
.qrl-label .qrl-text { display: flex; flex-direction: column; gap: 0.6mm; min-width: 0; }
.qrl-label .qrl-lab { display: none; }
.qrl-label .qrl-code { font-size: 9pt; }
.qrl-label .qrl-langs { gap: 0.8mm; }
.qrl-label .qrl-name { font-size: 7pt; }
.qrl-label .qrl-loc, .qrl-label .qrl-scan { font-size: 5.6pt; line-height: 1.2; }
.qrl-label .qrl-two .qrl-loc { display: none; }

/* Card 95 × 46 mm (12 per A4): QR left, languages side by side */
.qrl-sheet { width: 95mm; height: 46mm; padding: 3mm 3.5mm; border: 0.2mm dashed #bbb; display: grid; grid-template-columns: 36mm minmax(0, 1fr); gap: 3mm; align-items: center; }
.qrl-sheet .qrl-text { display: flex; flex-direction: column; gap: 1.2mm; min-width: 0; }
.qrl-sheet .qrl-lab { font-size: 6.5pt; }
.qrl-sheet .qrl-code { font-size: 13pt; }
.qrl-sheet .qrl-two { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2.5mm; }
.qrl-sheet .qrl-name { font-size: 8.5pt; }
.qrl-sheet .qrl-loc, .qrl-sheet .qrl-scan { font-size: 6.8pt; line-height: 1.25; }

/* Door sign A6 105 × 148 mm: big QR, languages side by side below */
.qrl-sign { width: 105mm; height: 148mm; padding: 8mm 8mm; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 3mm; }
.qrl-sign .qrl-qr { width: 66mm; }
.qrl-sign .qrl-text { display: contents; }
.qrl-sign .qrl-lab { font-size: 10pt; order: -2; }
.qrl-sign .qrl-code { font-size: 20pt; order: -1; }
.qrl-sign .qrl-langs { width: 100%; gap: 5mm; margin-top: 1mm; }
.qrl-sign .qrl-two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.qrl-sign .qrl-lang { align-items: center; gap: 1mm; }
.qrl-sign .qrl-name { font-size: 13pt; }
.qrl-sign .qrl-loc { font-size: 10pt; }
.qrl-sign .qrl-scan { font-size: 11pt; font-weight: 600; }

.qrl-grid { display: grid; grid-template-columns: repeat(2, 95mm); grid-auto-rows: 46mm; }
.qrl-preview { zoom: 1.5; box-shadow: var(--shadow-md); }
.qrl-preview.qrl-preview-sign { zoom: 0.9; }
@media (max-width: 420px) { .qrl-preview { zoom: 1.1; } .qrl-preview.qrl-preview-sign { zoom: 0.7; } }
.qrl-print { display: none; }
@media print {
  .qrl-screen { display: none !important; }
  .qrl-print { display: block; }
  .qrl-main { padding: 0 !important; }
  .qrl-sheet { border-color: #ddd; }
}
`;

const PAGE: Record<Size, string> = {
  label: "@page { size: 62mm 29mm; margin: 0; }",
  sheet: "@page { size: A4; margin: 10mm; }",
  sign: "@page { size: 105mm 148mm; margin: 0; }",
};

/**
 * Print page for an instrument's QR sticker (FR-2.5). The admin picks up to
 * two languages; every piece of text on the sticker appears in only those.
 */
export function QrLabel({ id, code, title, inactive, texts, defaultLangs }: {
  id: string; code: string; title: string; inactive: boolean;
  /** The sticker text in every supported language. */
  texts: StickerText[];
  defaultLangs: string[];
}) {
  const t = useTranslations("adm");
  const [size, setSize] = useState<Size>("label");
  const [langs, setLangs] = useState<string[]>(defaultLangs.slice(0, MAX_LANGS));
  const src = `/api/admin/equipment/${id}/qr?format=svg`;
  const shown = texts.filter((x) => langs.includes(x.lang));
  const two = shown.length > 1;
  const [saving, setSaving] = useState(false);

  /** The whole sticker as it looks in the preview (size and languages), at 300 dpi. */
  async function downloadPng() {
    setSaving(true);
    try {
      const blob = await stickerPng({ size, code, texts: shown, qrSrc: `/api/admin/equipment/${id}/qr?format=png` });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `sticker-${code.replace(/[^\w-]/g, "_")}-${size}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } finally {
      setSaving(false);
    }
  }

  const toggle = (l: string) =>
    setLangs((cur) => (cur.includes(l) ? (cur.length > 1 ? cur.filter((x) => x !== l) : cur) : cur.length < MAX_LANGS ? [...cur, l] : cur));

  const label = (key?: number) => (
    <div key={key} className={`qrl qrl-${size}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- generated SVG from our API, sized in mm */}
      <img className="qrl-qr" src={src} alt={t("qrAlt", { name: title })} />
      <div className="qrl-text">
        {shown.some((x) => x.lab) && (
          <span className="qrl-lab qrl-muted">{[...new Set(shown.map((x) => x.lab).filter(Boolean))].join(" · ")}</span>
        )}
        <span className="qrl-code">{code}</span>
        <div className={`qrl-langs ${two ? "qrl-two" : ""}`}>
          {shown.map((x) => (
            <div key={x.lang} className="qrl-lang" lang={x.lang}>
              <span className="qrl-name">{x.name}</span>
              {x.location && <span className="qrl-loc qrl-muted">{x.location}</span>}
              <span className="qrl-scan qrl-muted">{x.scan}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <main className="qrl-main px-4 pt-2 pb-8 md:px-8 md:pt-4">
      <style>{CSS + PAGE[size]}</style>

      <div className="qrl-screen no-print" style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 1100 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <Link href="/admin/equipment" className="btn btn-icon hidden md:inline-flex" aria-label={t("eqTitle")} style={{ borderRadius: "50%", boxShadow: "var(--shadow-sm)" }}>
            <CaretLeft weight="bold" size={18} />
          </Link>
          <div style={{ minWidth: 0 }}>
            <h1 className="text-[26px] md:text-[30px]" style={{ margin: 0 }}>{t("qrTitle")}</h1>
            <p style={{ fontSize: 14.5, color: "var(--muted)", margin: "2px 0 0" }}>{title} · {code}</p>
          </div>
        </div>

        {inactive && (
          <p className="tag tag-accent-2" style={{ display: "flex", gap: 6, fontSize: 14, padding: "10px 14px", borderRadius: 14, margin: 0 }}>
            <Warning weight="bold" size={18} style={{ flex: "none" }} aria-hidden />
            {t("qrInactive")}
          </p>
        )}

        <div className="grid md:grid-cols-[minmax(0,1fr)_380px]" style={{ gap: 18, alignItems: "start" }}>
          <section className="card" aria-label={t("qrPreview")} style={{ alignItems: "center", justifyContent: "center", padding: "28px 18px", minHeight: 260, background: "var(--color-neutral-100)", boxShadow: "inset 0 0 0 1px var(--color-neutral-200)" }}>
            <div style={{ overflowX: "auto", maxWidth: "100%", padding: "var(--space-2)" }}>
              <div className={`qrl-preview ${size === "sign" ? "qrl-preview-sign" : ""}`} style={{ width: "fit-content" }}>{label()}</div>
            </div>
            <p style={{ fontSize: 13.5, color: "var(--muted)", margin: 0, textAlign: "center", maxWidth: 420 }}>{t("qrHint")}</p>
          </section>

          <div className="card" style={{ gap: 20, padding: "20px 20px 22px" }}>
            <div role="group" aria-labelledby="qrl-langs" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span className="field-label" id="qrl-langs">{t("qrLangs")}</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {texts.map((x) => {
                  const on = langs.includes(x.lang);
                  const blocked = !on && langs.length >= MAX_LANGS;
                  return (
                    <button key={x.lang} type="button" className="chip" aria-pressed={on} disabled={blocked || (on && langs.length === 1)}
                      onClick={() => toggle(x.lang)}
                      style={{ minHeight: 44, paddingInline: 16, fontSize: 14, background: on ? undefined : "var(--color-field)", boxShadow: "none", opacity: blocked ? 0.55 : 1, cursor: blocked ? "not-allowed" : on && langs.length === 1 ? "default" : "pointer" }}>
                      {on && <Check weight="bold" size={14} aria-hidden />}
                      {t(`langName.${x.lang}`)}
                    </button>
                  );
                })}
              </div>
              <span className="field-hint">{langs.length >= MAX_LANGS && texts.length > MAX_LANGS ? t("qrLangsMax") : t("qrLangsHint")}</span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span className="field-label" id="qrl-size">{t("qrSize")}</span>
              <div role="radiogroup" aria-labelledby="qrl-size" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {(["label", "sheet", "sign"] as const).map((s) => (
                  <button key={s} type="button" role="radio" aria-checked={size === s} onClick={() => setSize(s)}
                    style={{
                      display: "flex", alignItems: "center", gap: 10, minHeight: 48, padding: "0 14px", borderRadius: 14, cursor: "pointer", textAlign: "left",
                      fontSize: 14, fontWeight: size === s ? 600 : 500, color: "var(--color-text)",
                      background: size === s ? "var(--color-accent-100)" : "var(--color-field)",
                      border: `1.5px solid ${size === s ? "var(--color-accent)" : "transparent"}`,
                    }}>
                    <span aria-hidden style={{ width: 18, height: 18, flex: "none", borderRadius: "50%", border: `1.5px solid ${size === s ? "var(--color-accent)" : "var(--color-neutral-500)"}`, background: size === s ? "var(--color-accent)" : "transparent", boxShadow: size === s ? "inset 0 0 0 3.5px var(--color-accent-100)" : "none" }} />
                    {s === "label" ? t("qrSizeLabel") : s === "sheet" ? t("qrSizeSheet") : t("qrSizeSign")}
                  </button>
                ))}
              </div>
            </div>

            <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => window.print()}>
              <Printer weight="bold" size={20} />
              {t("qrPrint")}
            </button>

            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, paddingTop: 14, borderTop: "1px solid var(--color-neutral-200)" }}>
              <span style={{ fontSize: 13.5, color: "var(--muted)", width: "100%" }}>{t("qrDownload")}</span>
              <button type="button" className="btn btn-soft" onClick={() => void downloadPng()} disabled={saving}>
                <DownloadSimple weight="bold" size={16} />
                {t("qrPng")}
              </button>
              <a className="btn btn-ghost" href={`/api/admin/equipment/${id}/qr?format=svg&download=1`} download>
                <DownloadSimple weight="bold" size={16} />
                {t("qrSvg")}
              </a>
            </div>
          </div>
        </div>
      </div>

      <div className="qrl-print" aria-hidden>
        {size === "sheet" ? <div className="qrl-grid">{Array.from({ length: 12 }, (_, i) => label(i))}</div> : label()}
      </div>
    </main>
  );
}
