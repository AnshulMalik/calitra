import "server-only";
import type { Locale } from "@/i18n/locales";

/**
 * The shared layout of the emails Calitra writes itself (lab welcome, member
 * invite): a teal header with the seal, a short letter, a list, one button.
 * Tables and inline styles so it renders the same in Gmail, Outlook and Apple
 * Mail; a small media query uses the full width on phones.
 * All text arrives already translated; this only escapes and lays it out.
 */
export type EmailContent = {
  lang: Locale;
  appUrl: string;
  subject: string;
  preheader: string;
  kicker: string;
  title: string;
  heroSub: string;
  greeting: string;
  intro: string;
  listTitle: string;
  /** [title, body] pairs. */
  items: [string, string][];
  /** Numbered when the items are steps in order; ticked when they are just points. */
  numbered: boolean;
  cta: string;
  link: string;
  expiry: string;
  reply: string;
  footer: string;
  tagline: string;
};

export function renderEmail(c: EmailContent): { subject: string; html: string; text: string } {
  const base = c.appUrl.replace(/\/$/, "");
  const font =
    c.lang === "ja"
      ? "'Hiragino Sans','Noto Sans JP','Yu Gothic',Meiryo,sans-serif"
      : "Inter,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

  const marker = (i: number) =>
    c.numbered
      ? `<div style="width:32px;height:32px;line-height:32px;border-radius:16px;background:#e8f4f7;color:#0b6b84;font-weight:700;font-size:15px;text-align:center">${i + 1}</div>`
      : `<div style="width:32px;height:32px;line-height:32px;border-radius:16px;background:#eef7f6;color:#115e59;font-weight:700;font-size:16px;text-align:center">&#10003;</div>`;

  const rows = c.items
    .map(
      ([title, body], i) => `
        <tr>
          <td width="42" valign="top" style="padding:0 0 18px">${marker(i)}</td>
          <td valign="top" style="padding:4px 0 18px">
            <div style="font-size:15px;font-weight:600;color:#1c1917;line-height:1.35">${esc(title)}</div>
            <div style="font-size:14px;color:#57534e;line-height:1.55;margin-top:2px">${esc(body)}</div>
          </td>
        </tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="${c.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>${esc(c.subject)}</title>
<style>
  @media (max-width: 600px) {
    .wrap { padding: 10px 6px 24px !important; }
    .card { border-radius: 20px !important; }
    .hero { padding: 26px 20px 24px !important; }
    .hero h1 { font-size: 25px !important; }
    .px { padding-left: 20px !important; padding-right: 20px !important; }
  }
</style></head>
<body style="margin:0;padding:0;background:#f4f2ee">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(c.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2ee;font-family:${font};color:#1c1917">
  <tr><td class="wrap" align="center" style="padding:32px 14px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="card" style="max-width:560px;background:#ffffff;border-radius:24px;overflow:hidden">
      <tr><td class="hero" style="background:#0b6b84;padding:36px 36px 34px;color:#ffffff">
        <img src="${base}/assets/seal-96.png" width="56" height="56" alt="Calitra" style="display:block;border:0;border-radius:16px;margin:0 0 26px">
        <div style="display:inline-block;background:rgba(255,255,255,0.16);color:#ffffff;font-size:13px;font-weight:600;padding:5px 12px;border-radius:999px">${esc(c.kicker)}</div>
        <h1 style="margin:16px 0 8px;font-size:30px;line-height:1.15;font-weight:700;letter-spacing:-0.02em;color:#ffffff">${esc(c.title)}</h1>
        <p style="margin:0;font-size:15px;line-height:1.55;color:rgba(255,255,255,0.82)">${esc(c.heroSub)}</p>
      </td></tr>
      <tr><td class="px" style="padding:32px 36px 8px">
        <p style="margin:0 0 12px;font-size:16px;font-weight:600">${esc(c.greeting)}</p>
        <p style="margin:0 0 28px;font-size:15px;line-height:1.65;color:#44403c">${esc(c.intro)}</p>
        <p style="margin:0 0 16px;font-size:13px;font-weight:600;color:#0b6b84">${esc(c.listTitle)}</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
      </td></tr>
      <tr><td class="px" style="padding:6px 36px 30px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="border-radius:16px;background:#0b6b84">
          <a href="${esc(c.link)}" style="display:block;padding:17px 24px;font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:16px">${esc(c.cta)} &rarr;</a>
        </td></tr></table>
        <p style="margin:14px 0 0;font-size:12.5px;line-height:1.55;color:#78716c;text-align:center">${esc(c.expiry)}</p>
      </td></tr>
      <tr><td class="px" style="padding:20px 36px 28px;border-top:1px solid #efebe5">
        <p style="margin:0;font-size:14px;line-height:1.6;color:#44403c">${esc(c.reply)}</p>
      </td></tr>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
      <tr><td style="padding:22px 20px 0;font-size:12px;line-height:1.6;color:#78716c;text-align:center">
        ${esc(c.footer)}<br><span style="color:#a8a29e">${esc(c.tagline)}</span>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;

  const text = [
    c.kicker,
    c.title,
    "",
    c.greeting,
    c.intro,
    "",
    c.listTitle,
    ...c.items.map(([title, body], i) => `${c.numbered ? `${i + 1}.` : "-"} ${title}: ${body}`),
    "",
    `${c.cta}: ${c.link}`,
    c.expiry,
    "",
    c.reply,
    "",
    c.footer,
  ].join("\n");

  return { subject: c.subject, html, text };
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
