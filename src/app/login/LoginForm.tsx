"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { EnvelopeSimple } from "@phosphor-icons/react";
import { api, errorCode } from "@/lib/client-api";

export function LoginForm({ next }: { next: string }) {
  const t = useTranslations();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setState("sending");
    try {
      await api("/api/auth/login", { body: { email, next } });
      setState("sent");
    } catch (err) {
      setError(t(`errors.${errorCode(err)}`));
      setState("idle");
    }
  }

  if (state === "sent") {
    return (
      <div role="status" style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 10, padding: "10px 4px 2px" }}>
        <span aria-hidden style={{ width: 52, height: 52, borderRadius: "50%", display: "grid", placeItems: "center", background: "var(--color-accent-100)", color: "var(--color-accent)" }}>
          <EnvelopeSimple size={26} weight="bold" />
        </span>
        <h2 style={{ fontSize: 20, margin: 0 }}>{t("login.sent")}</h2>
        <p style={{ fontSize: 14.5, color: "var(--muted)", margin: 0, textWrap: "pretty", overflowWrap: "anywhere" }}>{t("login.sentHint", { email })}</p>
        <button type="button" className="btn btn-soft" style={{ marginTop: 4 }} onClick={() => setState("idle")}>{t("login.again")}</button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 12 }} noValidate>
      <div className="field">
        <label htmlFor="email" style={{ fontSize: 13.5, color: "var(--color-neutral-800)" }}>{t("login.email")}</label>
        <input
          id="email"
          className="input"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          required
          placeholder={t("login.ph")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "email-error" : "email-hint"}
          style={{ minHeight: 54, borderRadius: 14 }}
        />
        {error && <span id="email-error" className="field-error">{error}</span>}
      </div>
      <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={state === "sending" || !email.trim()} style={{ fontWeight: 700 }}>
        {state === "sending" ? t("login.sending") : t("login.send")}
      </button>
      <p id="email-hint" style={{ fontSize: 13, color: "var(--muted)", margin: 0, textAlign: "center" }}>{t("login.hint")}</p>
    </form>
  );
}
