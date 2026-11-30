"use client";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { EnvelopeSimple } from "@phosphor-icons/react";
import { api, ApiError, errorCode } from "@/lib/client-api";
import { LOCALES } from "@/i18n/locales";

type Fields = { labName: string; name: string; email: string; language: string; timezone: string; website: string };

function timeZones(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf("timeZone");
  } catch {
    return ["Asia/Tokyo", "UTC"];
  }
}

/** Enter must not submit while an IME is still composing. */
function imeGuard(e: React.KeyboardEvent) {
  if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault();
}

export function SignupForm({ locale, defaultTimeZone }: { locale: string; defaultTimeZone: string }) {
  const t = useTranslations();
  const zones = useMemo(() => timeZones(), []);
  const [v, setV] = useState<Fields>({ labName: "", name: "", email: "", language: locale, timezone: defaultTimeZone, website: "" });
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const [bad, setBad] = useState<string[]>([]);

  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBad([]);
    setState("sending");
    try {
      await api("/api/signup", { body: v });
      setState("sent");
    } catch (err) {
      const code = errorCode(err);
      setBad(err instanceof ApiError ? (err.fields ?? []) : []);
      setError(code === "EMAIL_TAKEN" ? t("signup.taken") : t(`errors.${code}`));
      setState("idle");
    }
  }

  if (state === "sent") {
    return (
      <div role="status" className="card" style={{ alignItems: "center", textAlign: "center", gap: 10, marginTop: 14, padding: "26px 20px", borderRadius: 22 }}>
        <span aria-hidden style={{ width: 52, height: 52, borderRadius: "50%", display: "grid", placeItems: "center", background: "var(--color-accent-100)", color: "var(--color-accent)" }}>
          <EnvelopeSimple size={26} weight="bold" />
        </span>
        <h2 style={{ fontSize: 20, margin: 0 }}>{t("signup.doneTitle")}</h2>
        <p style={{ fontSize: 15, color: "var(--muted)", margin: 0, overflowWrap: "anywhere" }}>{t("signup.doneHint", { email: v.email })}</p>
      </div>
    );
  }

  const inv = (k: string) => (bad.includes(k) ? { "aria-invalid": true as const } : {});
  return (
    <form onSubmit={submit} noValidate className="card" style={{ gap: 16, marginTop: 14, padding: "20px 20px 22px", borderRadius: 22 }}>
      <div className="field">
        <label htmlFor="su-lab">{t("signup.labName")}</label>
        <input id="su-lab" className="input" onKeyDown={imeGuard} required placeholder={t("signup.labNamePh")} value={v.labName} onChange={set("labName")} {...inv("labName")} />
      </div>
      <div className="field">
        <label htmlFor="su-name">{t("signup.name")}</label>
        <input id="su-name" className="input" onKeyDown={imeGuard} required autoComplete="name" value={v.name} onChange={set("name")} {...inv("adminName")} />
      </div>
      <div className="field">
        <label htmlFor="su-email">{t("signup.email")}</label>
        <input id="su-email" className="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" required value={v.email} onChange={set("email")} {...inv("adminEmail")} aria-describedby="su-email-hint" />
        <span id="su-email-hint" className="field-hint">{t("signup.emailHint")}</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: "var(--space-3)" }}>
        <div className="field">
          <label htmlFor="su-lang">{t("signup.language")}</label>
          <select id="su-lang" className="input" value={v.language} onChange={set("language")}>
            {LOCALES.map((l) => <option key={l} value={l}>{t(`adm.langName.${l}`)}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="su-tz">{t("signup.timezone")}</label>
          <select id="su-tz" className="input" value={v.timezone} onChange={set("timezone")} {...inv("timezone")} aria-describedby="su-tz-hint">
            {zones.map((z) => <option key={z} value={z}>{z.replaceAll("_", " ")}</option>)}
          </select>
          <span id="su-tz-hint" className="field-hint">{t("signup.timezoneHint")}</span>
        </div>
      </div>
      {/* Honeypot for bots; hidden from people and assistive tech. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden value={v.website} onChange={set("website")} style={{ position: "absolute", left: -10000, width: 1, height: 1, opacity: 0 }} />
      {error && (
        <p role="alert" style={{ margin: 0, padding: "10px 12px", borderRadius: 14, fontSize: 14, background: "var(--color-accent-2-100)", color: "var(--color-accent-2-800)" }}>{error}</p>
      )}
      <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={state === "sending"} style={{ fontWeight: 700 }}>
        {state === "sending" ? t("signup.creating") : t("signup.submit")}
      </button>
    </form>
  );
}
