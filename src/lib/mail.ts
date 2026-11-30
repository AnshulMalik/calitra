import "server-only";

export type Mail = { to: string; subject: string; html: string; text: string };

const FROM_EMAIL = "no-reply@calitra.app";
const FROM_NAME = "Calitra";
const REPLY_TO = "hello@calitra.app";

/** True when the app runs against the local Supabase stack (`supabase start`). */
function isLocalStack() {
  return /\/\/(127\.0\.0\.1|localhost)[:/]/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
}

/**
 * Sends an email that Calitra writes itself (sign-in emails still come from
 * Supabase Auth). Production goes out through Resend. Against the local stack
 * it goes to the local mail catcher (Mailpit) instead, so development and tests
 * never send real email, even when a Resend key is present.
 * Returns false (and logs) on failure; callers decide whether that matters.
 */
export async function sendMail(mail: Mail): Promise<boolean> {
  try {
    if (isLocalStack()) {
      const res = await fetch(`${process.env.MAILPIT_URL ?? "http://127.0.0.1:54324"}/api/v1/send`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          From: { Email: FROM_EMAIL, Name: FROM_NAME },
          To: [{ Email: mail.to }],
          ReplyTo: [{ Email: REPLY_TO }],
          Subject: mail.subject,
          HTML: mail.html,
          Text: mail.text,
        }),
      });
      if (!res.ok) console.error("mailpit send failed", res.status, await res.text());
      return res.ok;
    }
    const key = process.env.RESEND_API_KEY;
    if (!key) {
      console.error("RESEND_API_KEY is not set; email not sent:", mail.subject);
      return false;
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: `${FROM_NAME} <${FROM_EMAIL}>`,
        to: [mail.to],
        reply_to: REPLY_TO,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      }),
    });
    if (!res.ok) console.error("resend send failed", res.status, await res.text());
    return res.ok;
  } catch (err) {
    console.error("sendMail failed", err);
    return false;
  }
}
