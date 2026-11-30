import "server-only";
import type { Locale } from "@/i18n/locales";
import { renderEmail } from "./layout";
import { emailTranslator as translator, hostOf } from "./i18n";

/**
 * The welcome a new lab's first admin receives: an invitation to set the lab
 * up, not a sign-in notice. "You're invited" when the Calitra team created the
 * lab (operator console), "Welcome" when they signed up themselves.
 */
export async function welcomeEmail(o: {
  lang: Locale; labName: string; adminName: string; via: "signup" | "operator"; link: string; appUrl: string;
}) {
  const t = await translator(o.lang, "email.welcome");
  const invite = o.via === "operator";
  return renderEmail({
    lang: o.lang,
    appUrl: o.appUrl,
    subject: invite ? t("subjectInvite", { lab: o.labName }) : t("subjectSignup", { lab: o.labName }),
    preheader: t("preheader"),
    kicker: invite ? t("kickerInvite") : t("kickerSignup"),
    title: t("title", { lab: o.labName }),
    heroSub: t("heroSub"),
    greeting: t("hi", { name: o.adminName }),
    intro: invite ? t("introInvite", { lab: o.labName }) : t("introSignup", { lab: o.labName }),
    listTitle: t("stepsTitle"),
    items: [[t("step1T"), t("step1")], [t("step2T"), t("step2")], [t("step3T"), t("step3")]],
    numbered: true,
    cta: t("cta", { lab: o.labName }),
    link: o.link,
    expiry: t("expiry", { url: hostOf(o.appUrl) }),
    reply: t("reply"),
    footer: t("footer", { lab: o.labName }),
    tagline: t("tagline"),
  });
}
