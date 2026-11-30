import "server-only";
import type { Locale } from "@/i18n/locales";
import { renderEmail } from "./layout";
import { emailTranslator as translator, hostOf } from "./i18n";

/** The invitation a lab member receives when their admin adds them (or resends it). */
export async function memberInviteEmail(o: {
  lang: Locale; labName: string; name: string; inviterName: string; link: string; appUrl: string;
}) {
  const t = await translator(o.lang, "email.invite");
  return renderEmail({
    lang: o.lang,
    appUrl: o.appUrl,
    subject: t("subject", { inviter: o.inviterName, lab: o.labName }),
    preheader: t("preheader"),
    kicker: t("kicker"),
    title: t("title", { lab: o.labName }),
    heroSub: t("heroSub"),
    greeting: t("hi", { name: o.name }),
    intro: t("intro", { inviter: o.inviterName, lab: o.labName }),
    listTitle: t("listTitle"),
    items: [[t("item1T"), t("item1")], [t("item2T"), t("item2")], [t("item3T"), t("item3")]],
    numbered: false,
    cta: t("cta", { lab: o.labName }),
    link: o.link,
    expiry: t("expiry", { url: hostOf(o.appUrl) }),
    reply: t("reply", { inviter: o.inviterName }),
    footer: t("footer", { inviter: o.inviterName, lab: o.labName }),
    tagline: t("tagline"),
  });
}
