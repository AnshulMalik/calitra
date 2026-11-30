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
      <div role="status" style={{ display: "flex", gap: "var(--space-3)", alignItems: "flex-start", marginTop: "var(--space-4)" }}>
        <EnvelopeSimple size={32} weight="duotone" color="var(--color-accent)" aria-hidden />
        <div>
          <h2 style={{ fontSize: 22, margin: 0 }}>{t("signup.doneTitle")}</h2>
          <p style={{ fontSize: 15, color: "var(--muted)", margin: 0 }}>{t("signup.doneHint", { email: v.email })}</p>
        </div>
      </div>
    );
  }

  const inv = (k: string) => (bad.includes(k) ? { "aria-invalid": true as const } : {});
  return (
    <form onSubmit={submit} noValidate style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)", marginTop: "var(--space-4)" }}>
      <div className="field">
        <label htmlFor="su-lab">{t("signup.labName")}</label>
        <input id="su-lab" className="input" required placeholder={t("signup.labNamePh")} value={v.labName} onChange={set("labName")} {...inv("labName")} />
      </div>
      <div className="field">
        <label htmlFor="su-name">{t("signup.name")}</label>
        <input id="su-name" className="input" required autoComplete="name" value={v.name} onChange={set("name")} {...inv("adminName")} />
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
      {error && <p role="alert" className="field-error" style={{ margin: 0, fontSize: 14 }}>{error}</p>}
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", flexWrap: "wrap" }}>
        <button type="submit" className="btn btn-primary" disabled={state === "sending"} style={{ minHeight: 52, fontSize: 16, paddingInline: "var(--space-6)" }}>
          {state === "sending" ? t("signup.creating") : t("signup.submit")}
        </button>
        <span style={{ fontSize: 13, color: "var(--muted)" }}>{t("signup.terms")}</span>
      </div>
    </form>
  );
}
