import "server-only";
import { createTranslator } from "next-intl";
import type { Locale } from "@/i18n/locales";

/**
 * The welcome email a new lab's first admin receives: an invitation, not a
 * sign-in notice. Built with tables and inline styles so it renders the same
 * in Gmail, Outlook and Apple Mail. Text comes from messages/<lang>/email.json.
 */
export async function welcomeEmail(opts: {
  lang: Locale;
  labName: string;
  adminName: string;
  via: "signup" | "operator";
  link: string;
  appUrl: string;
}) {
  const messages = (await import(`../../../messages/${opts.lang}/email.json`)).default;
  const t = createTranslator({ locale: opts.lang, messages, namespace: "email.welcome" });
  const invite = opts.via === "operator";
  const host = opts.appUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const logo = `${opts.appUrl.replace(/\/$/, "")}/assets/seal-96.png`;
  const font =
    opts.lang === "ja"
      ? "'Hiragino Sans','Noto Sans JP','Yu Gothic',Meiryo,sans-serif"
      : "Inter,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

  const subject = invite ? t("subjectInvite", { lab: opts.labName }) : t("subjectSignup", { lab: opts.labName });
  const steps = [
    [t("step1T"), t("step1")],
    [t("step2T"), t("step2")],
    [t("step3T"), t("step3")],
  ];

  const stepRows = steps
    .map(
      ([title, body], i) => `
        <tr>
          <td width="42" valign="top" style="padding:0 0 18px">
            <div style="width:32px;height:32px;line-height:32px;border-radius:16px;background:#e8f4f7;color:#0b6b84;font-weight:700;font-size:15px;text-align:center">${i + 1}</div>
          </td>
          <td valign="top" style="padding:4px 0 18px">
            <div style="font-size:15px;font-weight:600;color:#1c1917;line-height:1.35">${esc(title)}</div>
            <div style="font-size:14px;color:#57534e;line-height:1.55;margin-top:2px">${esc(body)}</div>
          </td>
        </tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="${opts.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>${esc(subject)}</title>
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
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(t("preheader"))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2ee;font-family:${font};color:#1c1917">
  <tr><td class="wrap" align="center" style="padding:32px 14px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="card" style="max-width:560px;background:#ffffff;border-radius:24px;overflow:hidden">
      <tr><td class="hero" style="background:#0b6b84;padding:36px 36px 34px;color:#ffffff">
        <img src="${logo}" width="56" height="56" alt="Calitra" style="display:block;border:0;border-radius:16px;margin:0 0 26px">
        <div style="display:inline-block;background:rgba(255,255,255,0.16);color:#ffffff;font-size:13px;font-weight:600;padding:5px 12px;border-radius:999px">${esc(invite ? t("kickerInvite") : t("kickerSignup"))}</div>
        <h1 style="margin:16px 0 8px;font-size:30px;line-height:1.15;font-weight:700;letter-spacing:-0.02em;color:#ffffff">${esc(t("title", { lab: opts.labName }))}</h1>
        <p style="margin:0;font-size:15px;line-height:1.55;color:rgba(255,255,255,0.82)">${esc(t("heroSub"))}</p>
      </td></tr>
      <tr><td class="px" style="padding:32px 36px 8px">
        <p style="margin:0 0 12px;font-size:16px;font-weight:600">${esc(t("hi", { name: opts.adminName }))}</p>
        <p style="margin:0 0 28px;font-size:15px;line-height:1.65;color:#44403c">${esc(invite ? t("introInvite", { lab: opts.labName }) : t("introSignup", { lab: opts.labName }))}</p>
        <p style="margin:0 0 16px;font-size:13px;font-weight:600;color:#0b6b84">${esc(t("stepsTitle"))}</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${stepRows}</table>
      </td></tr>
      <tr><td class="px" style="padding:6px 36px 30px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="border-radius:16px;background:#0b6b84">
          <a href="${esc(opts.link)}" style="display:block;padding:17px 24px;font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:16px">${esc(t("cta", { lab: opts.labName }))} &rarr;</a>
        </td></tr></table>
        <p style="margin:14px 0 0;font-size:12.5px;line-height:1.55;color:#78716c;text-align:center">${esc(t("expiry", { url: host }))}</p>
      </td></tr>
      <tr><td class="px" style="padding:20px 36px 28px;border-top:1px solid #efebe5">
        <p style="margin:0;font-size:14px;line-height:1.6;color:#44403c">${esc(t("reply"))}</p>
      </td></tr>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
      <tr><td style="padding:22px 20px 0;font-size:12px;line-height:1.6;color:#78716c;text-align:center">
        ${esc(t("footer", { lab: opts.labName }))}<br><span style="color:#a8a29e">${esc(t("tagline"))}</span>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;

  const text = [
    invite ? t("kickerInvite") : t("kickerSignup"),
    t("title", { lab: opts.labName }),
    "",
    t("hi", { name: opts.adminName }),
    invite ? t("introInvite", { lab: opts.labName }) : t("introSignup", { lab: opts.labName }),
    "",
    t("stepsTitle"),
    ...steps.map(([title, body], i) => `${i + 1}. ${title}: ${body}`),
    "",
    `${t("cta", { lab: opts.labName })}: ${opts.link}`,
    t("expiry", { url: host }),
    "",
    t("reply"),
    "",
    t("footer", { lab: opts.labName }),
  ].join("\n");

  return { subject, html, text };
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
