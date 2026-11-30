"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ArrowRight, EnvelopeSimple } from "@phosphor-icons/react";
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
      <div role="status" style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
        <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "flex-start" }}>
          <EnvelopeSimple size={32} weight="duotone" color="var(--color-accent)" aria-hidden />
          <div>
            <h2 style={{ fontSize: 22, margin: 0 }}>{t("login.sent")}</h2>
            <p style={{ fontSize: 15, color: "var(--muted)", margin: 0, textWrap: "pretty" }}>{t("login.sentHint", { email })}</p>
          </div>
        </div>
        <div>
          <button type="button" className="btn btn-ghost" onClick={() => setState("idle")}>{t("login.again")}</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }} noValidate>
      <div className="field">
        <label htmlFor="email" style={{ fontSize: 14 }}>{t("login.email")}</label>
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
          style={{ minHeight: 56, fontSize: 17 }}
        />
        {error && <span id="email-error" className="field-error">{error}</span>}
      </div>
      <div className="flex">
        <button
          type="submit"
          className="btn btn-primary w-full md:w-auto"
          disabled={state === "sending" || !email.trim()}
          style={{ minHeight: 56, fontSize: 18, paddingInline: "var(--space-6)" }}
        >
          {state === "sending" ? t("login.sending") : t("login.send")}
          <ArrowRight size={20} weight="duotone" aria-hidden />
        </button>
      </div>
      <p id="email-hint" style={{ fontSize: 14, color: "var(--muted)", margin: 0, textWrap: "pretty" }}>{t("login.hint")}</p>
    </form>
  );
}
