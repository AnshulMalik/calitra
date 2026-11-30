"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CaretLeft, DownloadSimple, Printer, Warning } from "@phosphor-icons/react";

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

      <div className="qrl-screen no-print" style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)", maxWidth: 760 }}>
        <Link href="/admin/equipment" className="hidden md:inline-flex" style={{ alignItems: "center", gap: 6, minHeight: 44, fontSize: 15, textDecoration: "none", alignSelf: "flex-start" }}>
          <CaretLeft weight="duotone" size={18} />
          {t("eqTitle")}
        </Link>
        <div>
          <h1 className="text-[30px] md:text-[36px]" style={{ margin: 0 }}>{t("qrTitle")}</h1>
          <p style={{ fontSize: 15, color: "var(--muted)", margin: "var(--space-1) 0 0" }}>{t("qrHint")}</p>
        </div>

        {inactive && (
          <p className="tag tag-accent-2" style={{ display: "flex", gap: 6, fontSize: 14, padding: "8px 12px", margin: 0 }}>
            <Warning weight="duotone" size={18} style={{ flex: "none" }} aria-hidden />
            {t("qrInactive")}
          </p>
        )}

        <div style={{ overflowX: "auto", padding: "var(--space-2) 0" }}>
          <div className={`qrl-preview ${size === "sign" ? "qrl-preview-sign" : ""}`} style={{ width: "fit-content" }}>{label()}</div>
        </div>

        <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
          <legend className="field-label" style={{ padding: 0, marginBottom: 5 }}>{t("qrLangs")}</legend>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2) var(--space-4)" }}>
            {texts.map((x) => {
              const on = langs.includes(x.lang);
              const blocked = !on && langs.length >= MAX_LANGS;
              return (
                <label key={x.lang} className="radio" style={{ opacity: blocked ? 0.55 : 1, cursor: blocked ? "not-allowed" : "pointer" }}>
                  <input type="checkbox" checked={on} disabled={blocked || (on && langs.length === 1)} onChange={() => toggle(x.lang)}
                    style={{ position: "static", opacity: 1, width: 18, height: 18, pointerEvents: "auto", accentColor: "var(--color-accent)" }} />
                  {t(`langName.${x.lang}`)}
                </label>
              );
            })}
          </div>
          <span className="field-hint">{langs.length >= MAX_LANGS && texts.length > MAX_LANGS ? t("qrLangsMax") : t("qrLangsHint")}</span>
        </fieldset>

        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
          <span className="field-label" id="qrl-size">{t("qrSize")}</span>
          <div className="seg" role="radiogroup" aria-labelledby="qrl-size" style={{ alignSelf: "flex-start", flexWrap: "wrap" }}>
            {(["label", "sheet", "sign"] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={size === s} className="seg-opt" onClick={() => setSize(s)}>
                {s === "label" ? t("qrSizeLabel") : s === "sheet" ? t("qrSizeSheet") : t("qrSizeSign")}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-2)" }}>
          <button type="button" className="btn btn-primary" style={{ minHeight: 56, fontSize: 16 }} onClick={() => window.print()}>
            <Printer weight="duotone" size={20} />
            {t("qrPrint")}
          </button>
          <span style={{ fontSize: 14, color: "var(--muted)", marginLeft: "var(--space-2)" }}>{t("qrDownload")}</span>
          <a className="btn btn-secondary" href={`/api/admin/equipment/${id}/qr?format=png&download=1`} download>
            <DownloadSimple weight="duotone" size={17} />
            {t("qrPng")}
          </a>
          <a className="btn btn-secondary" href={`/api/admin/equipment/${id}/qr?format=svg&download=1`} download>
            <DownloadSimple weight="duotone" size={17} />
            {t("qrSvg")}
          </a>
        </div>
      </div>

      <div className="qrl-print" aria-hidden>
        {size === "sheet" ? <div className="qrl-grid">{Array.from({ length: 12 }, (_, i) => label(i))}</div> : label()}
      </div>
    </main>
  );
}
