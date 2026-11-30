"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckCircle, PaperPlaneTilt, Prohibit, WarningCircle } from "@phosphor-icons/react";
import { api, ApiError, errorCode } from "@/lib/client-api";
import { LOCALES } from "@/i18n/locales";
import { formatDate, type Locale } from "@/lib/time";

export type LabRow = {
  id: string; name: string; timezone: string; isActive: boolean; via: "signup" | "operator";
  createdAt: string; members: number; admins: { email: string; joined: boolean }[]; instruments: number;
};

export function OperatorConsole({ labs, locale }: { labs: LabRow[]; locale: Locale }) {
  const t = useTranslations();
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const [v, setV] = useState({ labName: "", name: "", email: "", language: locale as string, timezone: "Asia/Tokyo" });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV((p) => ({ ...p, [k]: e.target.value }));

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/operator/labs", { body: v });
      setNotice(t("operator.created_ok", { email: v.email }));
      setV((p) => ({ ...p, labName: "", name: "", email: "" }));
      router.refresh();
    } catch (err) {
      const code = errorCode(err);
      setError(code === "EMAIL_TAKEN" ? t("signup.taken") : t(`errors.${code}`) + (err instanceof ApiError && err.fields?.length ? ` (${err.fields.join(", ")})` : ""));
    } finally {
      setBusy(false);
    }
  }

  async function resend(lab: LabRow) {
    setSending(lab.id);
    setError(null);
    try {
      const r = await api<{ sent: string[] }>(`/api/operator/labs/${lab.id}/invite`, { method: "POST" });
      setNotice(t("operator.inviteSent", { emails: r.sent.join(", ") }));
      router.refresh();
    } catch (err) {
      setError(t(`errors.${errorCode(err)}`));
    } finally {
      setSending(null);
    }
  }

  async function toggle(lab: LabRow) {
    try {
      await api(`/api/operator/labs/${lab.id}`, { method: "PATCH", body: { is_active: !lab.isActive } });
      setNotice(lab.isActive ? t("operator.disabled_ok") : t("operator.enabled_ok"));
      router.refresh();
    } catch (err) {
      setError(t(`errors.${errorCode(err)}`));
    }
  }

  return (
    <>
      <div>
        <h1 className="text-[28px] md:text-[32px]" style={{ margin: 0 }}>{t("operator.title")}</h1>
        <p className="text-muted" style={{ margin: "4px 0 0" }}>{t("operator.lede")} · {t("operator.count", { n: labs.length })}</p>
      </div>
      {notice && (
        <p role="status" style={{ display: "flex", gap: 8, alignItems: "center", padding: "10px 14px", borderRadius: 14, fontSize: 14, margin: 0, background: "var(--color-ok-100)", color: "var(--color-ok-800)" }}>
          <CheckCircle weight="bold" size={18} aria-hidden style={{ flex: "none" }} />{notice}
        </p>
      )}
      {error && (
        <p role="alert" style={{ display: "flex", gap: 8, alignItems: "center", padding: "10px 14px", borderRadius: 14, fontSize: 14, margin: 0, background: "var(--color-accent-2-100)", color: "var(--color-accent-2-800)" }}>
          <WarningCircle weight="bold" size={18} aria-hidden style={{ flex: "none" }} />{error}
        </p>
      )}

      <div className="table-card">
        <table className="table" style={{ minWidth: 860 }}>
          <thead>
            <tr>
              <th>{t("operator.name")}</th>
              <th>{t("operator.admins")}</th>
              <th>{t("operator.members")}</th>
              <th>{t("operator.instruments")}</th>
              <th>{t("operator.created")}</th>
              <th>{t("operator.status")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {labs.map((l) => (
              <tr key={l.id} style={{ color: l.isActive ? undefined : "var(--color-neutral-700)" }}>
                <td>
                  <div style={{ fontWeight: 600 }}>{l.name}</div>
                  <div className="text-muted" style={{ fontSize: 12.5 }}>{l.timezone} · {l.via === "signup" ? t("operator.viaSignup") : t("operator.viaOperator")}</div>
                </td>
                <td style={{ fontSize: 13 }}>
                  {l.admins.length === 0 ? "—" : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {l.admins.map((a) => (
                        <div key={a.email} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 8px" }}>
                          <span style={{ overflowWrap: "anywhere" }}>{a.email}</span>
                          {a.joined ? (
                            <span className="tag tag-ok" style={{ fontSize: 11.5, padding: "1px 8px" }}>{t("operator.joined")}</span>
                          ) : (
                            <span className="tag tag-neutral" style={{ fontSize: 11.5, padding: "1px 8px" }} title={t("operator.invitePendingHint")}>
                              <PaperPlaneTilt weight="bold" size={12} aria-hidden />{t("operator.invitePending")}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </td>
                <td className="tabular">{l.members}</td>
                <td className="tabular">{l.instruments}</td>
                <td>{formatDate(new Date(l.createdAt), locale, "UTC")}</td>
                <td>
                  {l.isActive ? (
                    <span className="tag tag-ok"><CheckCircle weight="bold" size={13} aria-hidden />{t("operator.active")}</span>
                  ) : (
                    <span className="tag tag-neutral"><Prohibit weight="bold" size={13} aria-hidden />{t("operator.disabled")}</span>
                  )}
                </td>
                <td style={{ textAlign: "right" }}>
                  <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  {l.isActive && l.admins.some((a) => !a.joined) && (
                    <button type="button" className="btn btn-soft" style={{ padding: "8px 14px", fontSize: 13 }} disabled={sending === l.id} onClick={() => resend(l)}>
                      <PaperPlaneTilt weight="bold" size={15} aria-hidden />{t("operator.resendInvite")}
                    </button>
                  )}
                  <button type="button" className={l.isActive ? "btn btn-danger" : "btn btn-soft"} style={{ padding: "8px 14px", fontSize: 13 }} onClick={() => toggle(l)}>
                    {l.isActive ? t("operator.disable") : t("operator.enable")}
                  </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form onSubmit={create} className="card" style={{ maxWidth: 680, gap: 16, padding: "20px 20px 22px", borderRadius: 22 }}>
        <h2 style={{ fontSize: 20, margin: 0 }}>{t("operator.createTitle")}</h2>
        <div className="field"><label htmlFor="op-lab">{t("signup.labName")}</label><input id="op-lab" className="input" required value={v.labName} onChange={set("labName")} /></div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: "var(--space-3)" }}>
          <div className="field"><label htmlFor="op-name">{t("signup.name")}</label><input id="op-name" className="input" required value={v.name} onChange={set("name")} /></div>
          <div className="field"><label htmlFor="op-email">{t("signup.email")}</label><input id="op-email" className="input" type="email" required value={v.email} onChange={set("email")} /></div>
          <div className="field">
            <label htmlFor="op-lang">{t("signup.language")}</label>
            <select id="op-lang" className="input" value={v.language} onChange={set("language")}>
              {LOCALES.map((l) => <option key={l} value={l}>{t(`adm.langName.${l}`)}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="op-tz">{t("signup.timezone")}</label><input id="op-tz" className="input" required value={v.timezone} onChange={set("timezone")} /></div>
        </div>
        <div><button type="submit" className="btn btn-primary btn-lg" disabled={busy}>{t("operator.create")}</button></div>
      </form>
    </>
  );
}
