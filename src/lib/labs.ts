import "server-only";
import { LOCALES, isLocale, type Locale } from "@/i18n/locales";
import { createAdminClient } from "./supabase/admin";
import { USER_TEXT_FIELDS, resolveI18n } from "./i18n-fields";
import { translateTexts } from "./translate";
import { sendMail } from "./mail";
import { welcomeEmail } from "./emails/welcome";
import type { ErrorCode } from "./types";

export type NewLab = {
  labName: string;
  timezone: string;
  language: string;
  adminName: string;
  adminEmail: string;
  via: "signup" | "operator";
};

export type NewLabResult = { ok: true; labId: string } | { ok: false; code: ErrorCode; fields?: string[] };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function validateNewLab(input: Partial<NewLab>): string[] {
  const fields: string[] = [];
  if (!input.labName?.trim() || input.labName.trim().length > 120) fields.push("labName");
  if (!input.timezone || !isTimeZone(input.timezone)) fields.push("timezone");
  if (!isLocale(input.language)) fields.push("language");
  if (!input.adminName?.trim() || input.adminName.trim().length > 120) fields.push("adminName");
  if (!input.adminEmail || !EMAIL.test(input.adminEmail.trim())) fields.push("adminEmail");
  return fields;
}

/**
 * Creates a lab and its first admin, then emails them a sign-in link.
 * Used by self-serve sign-up and by the Calitra operator page. Runs with the
 * service role (there is no lab yet for row-level security to scope to), so
 * callers must validate and authorize first. Rolls back on failure.
 */
export async function createLabWithAdmin(input: NewLab, origin: string): Promise<NewLabResult> {
  const fields = validateNewLab(input);
  if (fields.length) return { ok: false, code: "VALIDATION", fields };
  const lang = input.language as Locale;
  const email = input.adminEmail.trim().toLowerCase();
  const labName = input.labName.trim();
  const admin = createAdminClient();

  // One email belongs to one lab (everyone signs in at the same address).
  const { data: existing } = await admin.from("users").select("id").eq("email", email).limit(1);
  if (existing?.length) return { ok: false, code: "EMAIL_TAKEN", fields: ["adminEmail"] };

  // The lab's name in every language, translated once now.
  const name: Record<string, string> = { [lang]: labName };
  for (const to of LOCALES) {
    if (to === lang) continue;
    const out = await translateTexts([labName], lang, to);
    if (out?.[0]) name[to] = out[0];
  }

  const { data: lab, error: labErr } = await admin
    .from("labs")
    .insert({ name, timezone: input.timezone, default_language: lang, created_via: input.via })
    .select("id")
    .single();
  if (labErr || !lab) {
    console.error("lab insert failed", labErr);
    return { ok: false, code: "UNKNOWN" };
  }

  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { lang },
  });
  if (authErr || !created.user) {
    await admin.from("labs").delete().eq("id", lab.id);
    if (authErr?.code === "email_exists") return { ok: false, code: "EMAIL_TAKEN", fields: ["adminEmail"] };
    console.error("createUser failed", authErr);
    return { ok: false, code: "UNKNOWN" };
  }

  const names = await resolveI18n({ name: input.adminName }, USER_TEXT_FIELDS, null, lang, translateTexts);
  const { error: userErr } = await admin.from("users").insert({
    id: created.user.id,
    lab_id: lab.id,
    email,
    name: input.adminName.trim(),
    name_i18n: names.patch.name_i18n,
    translation_meta: names.meta,
    role: "admin",
    preferred_language: lang,
  });
  if (userErr) {
    console.error("admin user insert failed", userErr);
    await admin.auth.admin.deleteUser(created.user.id);
    await admin.from("labs").delete().eq("id", lab.id);
    return { ok: false, code: "UNKNOWN" };
  }

  // The welcome email: a one-time sign-in link straight into adding equipment,
  // written by Calitra (not Supabase's plain sign-in template).
  const appUrl = process.env.APP_URL ?? origin;
  const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (linkErr || !linkData.properties?.hashed_token) {
    console.error("welcome link failed", linkErr?.code, linkErr?.message);
  } else {
    const confirm = new URL("/auth/confirm", appUrl);
    confirm.searchParams.set("next", "/admin/equipment");
    confirm.searchParams.set("token_hash", linkData.properties.hashed_token);
    confirm.searchParams.set("type", "magiclink");
    const mail = await welcomeEmail({ lang, labName, adminName: input.adminName.trim(), via: input.via, link: confirm.toString(), appUrl });
    await sendMail({ to: email, ...mail });
  }

  return { ok: true, labId: lab.id };
}
