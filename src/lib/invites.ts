import "server-only";
import { isLocale, DEFAULT_LOCALE, type Locale } from "@/i18n/locales";
import { createAdminClient } from "./supabase/admin";
import { sendMail } from "./mail";
import { welcomeEmail } from "./emails/welcome";
import { memberInviteEmail } from "./emails/invite";

/** Seconds between two invites to the same person (stops double clicks and spamming). */
export const RESEND_COOLDOWN_S = 60;

/** A one-time sign-in link that lands on `next` (built from a Supabase magic-link token). */
async function signInLink(email: string, next: string, appUrl: string): Promise<string | null> {
  const { data, error } = await createAdminClient().auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) {
    console.error("invite link failed", error?.code, error?.message);
    return null;
  }
  const url = new URL("/auth/confirm", appUrl);
  url.searchParams.set("next", next);
  url.searchParams.set("token_hash", data.properties.hashed_token);
  url.searchParams.set("type", "magiclink");
  return url.toString();
}

/** Remembers when the person was last invited (on their auth identity, beside their language). */
async function markInvited(userId: string) {
  const admin = createAdminClient();
  const { data } = await admin.auth.admin.getUserById(userId);
  const meta = data.user?.user_metadata ?? {};
  await admin.auth.admin.updateUserById(userId, { user_metadata: { ...meta, invited_at: new Date().toISOString() } });
}

export type InviteState = {
  /** Has signed in at least once. */
  joined: boolean;
  /** When the last invite went out, if Calitra recorded it. */
  invitedAt: string | null;
};

/** Sign-in state per user id, read from their auth identities. */
export async function inviteStates(userIds: string[]): Promise<Record<string, InviteState>> {
  const admin = createAdminClient();
  const out: Record<string, InviteState> = {};
  await Promise.all(
    userIds.map(async (id) => {
      const { data } = await admin.auth.admin.getUserById(id);
      const u = data.user;
      out[id] = {
        joined: Boolean(u?.last_sign_in_at),
        invitedAt: typeof u?.user_metadata?.invited_at === "string" ? u.user_metadata.invited_at : null,
      };
    }),
  );
  return out;
}

/** True when an invite went out less than RESEND_COOLDOWN_S ago. */
export function tooSoon(state: InviteState | undefined): boolean {
  if (!state?.invitedAt) return false;
  return Date.now() - new Date(state.invitedAt).getTime() < RESEND_COOLDOWN_S * 1000;
}

const asLocale = (l: unknown): Locale => (isLocale(l) ? l : DEFAULT_LOCALE);

/** The lab-setup welcome for a lab's admin (on creation, and when the operator resends it). */
export async function sendLabWelcome(o: {
  userId: string; email: string; lang: string; labName: string; adminName: string; via: "signup" | "operator"; appUrl: string;
}): Promise<boolean> {
  // Never throws: a failed email must not undo the lab that was just created.
  try {
    const link = await signInLink(o.email, "/admin/equipment", o.appUrl);
    if (!link) return false;
    const mail = await welcomeEmail({ lang: asLocale(o.lang), labName: o.labName, adminName: o.adminName, via: o.via, link, appUrl: o.appUrl });
    const ok = await sendMail({ to: o.email, ...mail });
    if (ok) await markInvited(o.userId);
    return ok;
  } catch (err) {
    console.error("lab welcome failed", err);
    return false;
  }
}

/** The invitation for someone an admin added to their lab (on adding, and when the admin resends it). */
export async function sendMemberInvite(o: {
  userId: string; email: string; lang: string; labName: string; name: string; inviterName: string; appUrl: string;
}): Promise<boolean> {
  // Never throws: a failed email must not undo adding the person.
  try {
    const link = await signInLink(o.email, "/", o.appUrl);
    if (!link) return false;
    const mail = await memberInviteEmail({ lang: asLocale(o.lang), labName: o.labName, name: o.name, inviterName: o.inviterName, link, appUrl: o.appUrl });
    const ok = await sendMail({ to: o.email, ...mail });
    if (ok) await markInvited(o.userId);
    return ok;
  } catch (err) {
    console.error("member invite failed", err);
    return false;
  }
}
