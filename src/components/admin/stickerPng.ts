/**
 * Draws a QR sticker (code, name, location, "scan to book", lab, in up to two
 * languages) as a print-resolution PNG, matching the print layouts in QrLabel.
 * Drawn on a canvas in the browser so the image uses the same fonts as the page.
 */
import type { StickerText } from "./QrLabel";

export type StickerSize = "label" | "sheet" | "sign";

const DPI = 300;
const mm = (v: number) => (v / 25.4) * DPI;
const pt = (v: number) => (v / 72) * DPI;
const INK = "#000000";
const MUTED = "#3f3f46";

/** Sticker size in mm (same as the print CSS). */
const PAPER: Record<StickerSize, [number, number]> = { label: [62, 29], sheet: [95, 46], sign: [105, 148] };

type Line = { text: string; weight: number; size: number; color: string; maxLines: number; gap: number };

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("QR image failed to load"));
    img.src = src;
  });
}

/** Splits text into breakable pieces: words for Latin text, single characters for Japanese. */
const CJK = "\\u3000-\\u30ff\\u3400-\\u9fff\\uff00-\\uffef";
// Japanese breaks between any two characters; Latin words also after "/" or "-" (e.g. "Charge/discharge").
const TOKEN = new RegExp(`[${CJK}]|[^\\s${CJK}/-]+[/-]?\\s*|[/-]\\s*|\\s+`, "g");

function tokens(text: string): string[] {
  return text.match(TOKEN) ?? [text];
}

/** A piece wider than the whole line is cut into characters so it can still wrap. */
function fit(ctx: CanvasRenderingContext2D, toks: string[], width: number): string[] {
  return toks.flatMap((t) => (ctx.measureText(t.trim()).width > width ? [...t] : [t]));
}

/** Wraps to the width; the last allowed line ends with … if text remains. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const tok of fit(ctx, tokens(text), width)) {
    const next = cur + tok;
    if (ctx.measureText(next.trimEnd()).width <= width || cur === "") {
      cur = next;
      continue;
    }
    lines.push(cur.trimEnd());
    cur = tok.trimStart();
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && cur) lines.push(cur.trimEnd());
  const used = lines.join("").replace(/\s/g, "").length;
  if (used < text.replace(/\s/g, "").length && lines.length) {
    let last = lines[lines.length - 1];
    while (last && ctx.measureText(last + "…").width > width) last = last.slice(0, -1);
    lines[lines.length - 1] = last.trimEnd() + "…";
  }
  return lines;
}

export async function stickerPng(o: {
  size: StickerSize; code: string; texts: StickerText[]; qrSrc: string;
}): Promise<Blob> {
  const family = getComputedStyle(document.body).fontFamily || "sans-serif";
  // Make sure both scripts' faces are ready before measuring.
  await Promise.all([
    document.fonts.load(`700 40px ${family}`, "CALITRA ABC"),
    document.fonts.load(`700 40px ${family}`, "研究機器の予約"),
  ]).catch(() => undefined);
  await document.fonts.ready;

  const [wmm, hmm] = PAPER[o.size];
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(mm(wmm));
  canvas.height = Math.round(mm(hmm));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = "top";

  const font = (l: Pick<Line, "weight" | "size">) => `${l.weight} ${pt(l.size)}px ${family}`;
  const lh = (size: number) => pt(size) * 1.22;

  /** Lays out a column of lines; returns its height and a draw function. */
  const column = (lines: Line[], width: number) => {
    const laid = lines.map((l) => {
      ctx.font = font(l);
      return { l, rows: wrap(ctx, l.text, width, l.maxLines) };
    });
    const height = laid.reduce((h, { l, rows }, i) => h + (i ? mm(l.gap) : 0) + rows.length * lh(l.size), 0);
    const draw = (x: number, y: number, align: CanvasTextAlign) => {
      let cy = y;
      laid.forEach(({ l, rows }, i) => {
        if (i) cy += mm(l.gap);
        ctx.font = font(l);
        ctx.fillStyle = l.color;
        ctx.textAlign = align;
        for (const r of rows) {
          ctx.fillText(r, align === "center" ? x + width / 2 : x, cy);
          cy += lh(l.size);
        }
      });
    };
    return { height, draw };
  };

  const qr = await loadImage(o.qrSrc);
  ctx.imageSmoothingEnabled = false;
  const labs = [...new Set(o.texts.map((x) => x.lab).filter(Boolean))].join(" · ");
  const two = o.texts.length > 1;

  if (o.size === "label") {
    // QR left, code and languages stacked on the right
    const q = mm(23);
    ctx.drawImage(qr, mm(2), (canvas.height - q) / 2, q, q);
    const x = mm(27), width = mm(62 - 27 - 2);
    const lines: Line[] = [{ text: o.code, weight: 700, size: 9, color: INK, maxLines: 1, gap: 0 }];
    o.texts.forEach((t, i) => {
      lines.push({ text: t.name, weight: 600, size: 7, color: INK, maxLines: two ? 1 : 2, gap: i ? 0.9 : 0.6 });
      if (!two && t.location) lines.push({ text: t.location, weight: 400, size: 5.6, color: MUTED, maxLines: 1, gap: 0.3 });
      lines.push({ text: t.scan, weight: 400, size: 5.6, color: MUTED, maxLines: 1, gap: 0.3 });
    });
    const col = column(lines, width);
    col.draw(x, (canvas.height - col.height) / 2, "left");
  } else if (o.size === "sheet") {
    // QR left; lab, code, then languages side by side on the right
    const q = mm(36);
    ctx.drawImage(qr, mm(3.5), (canvas.height - q) / 2, q, q);
    const x = mm(42.5), width = mm(95 - 42.5 - 3.5), gutter = mm(2.5);
    const head = column(
      [
        ...(labs ? [{ text: labs, weight: 400, size: 6.5, color: MUTED, maxLines: 1, gap: 0 }] : []),
        { text: o.code, weight: 700, size: 13, color: INK, maxLines: 1, gap: 1.2 },
      ],
      width,
    );
    const colW = two ? (width - gutter) / 2 : width;
    const cols = o.texts.map((t) =>
      column(
        [
          { text: t.name, weight: 600, size: 8.5, color: INK, maxLines: 3, gap: 0 },
          ...(t.location ? [{ text: t.location, weight: 400, size: 6.8, color: MUTED, maxLines: 2, gap: 0.6 }] : []),
          { text: t.scan, weight: 400, size: 6.8, color: MUTED, maxLines: 1, gap: 0.6 },
        ],
        colW,
      ),
    );
    const body = Math.max(...cols.map((c) => c.height));
    const total = head.height + mm(1.6) + body;
    const top = (canvas.height - total) / 2;
    head.draw(x, top, "left");
    cols.forEach((c, i) => c.draw(x + i * (colW + gutter), top + head.height + mm(1.6), "left"));
  } else {
    // Door sign: lab, code, big QR, languages side by side below, all centred
    const pad = mm(8), width = canvas.width - 2 * pad, gutter = mm(5);
    let y = pad;
    const head = column(
      [
        ...(labs ? [{ text: labs, weight: 400, size: 10, color: MUTED, maxLines: 1, gap: 0 }] : []),
        { text: o.code, weight: 700, size: 20, color: INK, maxLines: 1, gap: 2 },
      ],
      width,
    );
    head.draw(pad, y, "center");
    y += head.height + mm(3);
    const q = mm(66);
    ctx.drawImage(qr, (canvas.width - q) / 2, y, q, q);
    y += q + mm(4);
    const colW = two ? (width - gutter) / 2 : width;
    o.texts.forEach((t, i) => {
      column(
        [
          { text: t.name, weight: 600, size: 13, color: INK, maxLines: 2, gap: 0 },
          ...(t.location ? [{ text: t.location, weight: 400, size: 10, color: MUTED, maxLines: 2, gap: 1 }] : []),
          { text: t.scan, weight: 600, size: 11, color: MUTED, maxLines: 1, gap: 1.2 },
        ],
        colW,
      ).draw(pad + i * (colW + gutter), y, "center");
    });
  }

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG export failed"))), "image/png"));
}
