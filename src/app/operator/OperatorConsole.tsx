"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { api, ApiError, errorCode } from "@/lib/client-api";
import { LOCALES } from "@/i18n/locales";
import { formatDate, type Locale } from "@/lib/time";

export type LabRow = {
  id: string; name: string; timezone: string; isActive: boolean; via: "signup" | "operator";
  createdAt: string; members: number; admins: string[]; instruments: number;
};

export function OperatorConsole({ labs, locale }: { labs: LabRow[]; locale: Locale }) {
  const t = useTranslations();
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
        <h1 style={{ margin: 0 }}>{t("operator.title")}</h1>
        <p className="text-muted" style={{ margin: "4px 0 0" }}>{t("operator.lede")} · {t("operator.count", { n: labs.length })}</p>
      </div>
      {notice && <p role="status" className="tag tag-accent" style={{ display: "block", padding: "8px 12px", fontSize: 14, margin: 0 }}>{notice}</p>}
      {error && <p role="alert" className="tag tag-accent-2" style={{ display: "block", padding: "8px 12px", fontSize: 14, margin: 0 }}>{error}</p>}

      <div style={{ overflowX: "auto" }}>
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
              <tr key={l.id} style={{ color: l.isActive ? undefined : "var(--muted)" }}>
                <td>
                  <div style={{ fontWeight: 600 }}>{l.name}</div>
                  <div className="text-muted" style={{ fontSize: 12.5 }}>{l.timezone} · {l.via === "signup" ? t("operator.viaSignup") : t("operator.viaOperator")}</div>
                </td>
                <td style={{ fontSize: 13 }}>{l.admins.join(", ") || "—"}</td>
                <td className="tabular">{l.members}</td>
                <td className="tabular">{l.instruments}</td>
                <td>{formatDate(new Date(l.createdAt), locale, "UTC")}</td>
                <td>{l.isActive ? t("operator.active") : t("operator.disabled")}</td>
                <td style={{ textAlign: "right" }}>
                  <button type="button" className={l.isActive ? "btn btn-danger" : "btn btn-secondary"} onClick={() => toggle(l)}>
                    {l.isActive ? t("operator.disable") : t("operator.enable")}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form onSubmit={create} className="card" style={{ maxWidth: 640, gap: "var(--space-3)" }}>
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
        <div><button type="submit" className="btn btn-primary" disabled={busy}>{t("operator.create")}</button></div>
      </form>
    </>
  );
}
