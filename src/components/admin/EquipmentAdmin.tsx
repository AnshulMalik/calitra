"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  ArrowCounterClockwise, CheckCircle, Flask, PencilSimple, Plus, Prohibit, QrCode, Warning, Wrench,
} from "@phosphor-icons/react";
import { api, errorCode } from "@/lib/client-api";
import { formatDate, formatDuration, type Locale } from "@/lib/time";
import type { EquipmentView } from "@/lib/views";
import { EquipmentForm } from "./EquipmentForm";
import { DeactivateDialog } from "./DeactivateDialog";
import { matches, Modal, SearchBox, useToast } from "./ui";

type FormState = { eq: EquipmentView | null } | null;
type Deact = { eq: EquipmentView; phase: "confirm" | "done"; remaining?: number; error?: string | null } | null;

/** Admin · Equipment list: table on desktop, cards on phones. */
export function EquipmentAdmin({ equipment, future, stats, tabs, tz, locale }: {
  equipment: EquipmentView[]; future: Record<string, number>;
  /** Summary figures, computed on the server. */
  stats: { total: number; active: number; maintenance: number; week: number };
  /** The Equipment | Users switch (server-rendered). */
  tabs: React.ReactNode;
  tz: string; locale: Locale;
}) {
  const t = useTranslations("adm");
  const te = useTranslations("errors");
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [form, setForm] = useState<FormState>(null);
  const [deact, setDeact] = useState<Deact>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const rows = equipment.filter((e) =>
    matches(q, e.name, e.code, e.model, e.location, e.area),
  );
  const name = (e: EquipmentView) => e.name;

  const rules = (e: EquipmentView) => {
    const r = t("rulesFmt", { a: formatDuration(e.min_slot_minutes, locale), b: formatDuration(e.max_slot_minutes, locale) });
    return e.advance_days ? t("rulesAdv", { rules: r, n: e.advance_days }) : r;
  };

  async function deactivate() {
    if (!deact) return;
    setBusy(deact.eq.id);
    try {
      const r = await api<{ futureBookings: number }>(`/api/admin/equipment/${deact.eq.id}`, { method: "PATCH", body: { status: "inactive" } });
      setDeact({ eq: deact.eq, phase: "done", remaining: r.futureBookings });
      router.refresh();
    } catch (err) {
      setDeact({ ...deact, error: te(errorCode(err)) });
    } finally {
      setBusy(null);
    }
  }

  async function reactivate(e: EquipmentView) {
    setBusy(e.id);
    try {
      await api(`/api/admin/equipment/${e.id}`, { method: "PATCH", body: { status: "active" } });
      toast.show(t("reactivated", { name: name(e) }));
      router.refresh();
    } catch (err) {
      toast.show(te(errorCode(err)));
    } finally {
      setBusy(null);
    }
  }

  const statusTag = (e: EquipmentView) => {
    const n = future[e.id] ?? 0;
    let tag: React.ReactNode;
    if (e.status === "inactive") {
      tag = <span className="tag tag-neutral"><Prohibit weight="bold" size={13} aria-hidden />{t("inactive")}</span>;
    } else if (e.status === "maintenance") {
      tag = (
        <span className="tag tag-neutral">
          <Wrench weight="bold" size={13} aria-hidden />
          {e.maintenance_until ? t("maintUntil", { d: formatDate(new Date(e.maintenance_until), locale, tz) }) : t("maintenance")}
        </span>
      );
    } else {
      tag = <span className="tag tag-accent"><CheckCircle weight="bold" size={13} aria-hidden />{t("active")}</span>;
    }
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4 }}>
        {tag}
        {e.status === "inactive" && n > 0 && (
          <span className="tag tag-accent-2">
            <Warning weight="bold" size={13} aria-hidden />
            {t("futureFlag", { n })}
          </span>
        )}
      </div>
    );
  };

  const actions = (e: EquipmentView) => {
    const off = e.status === "inactive";
    const cls = "btn btn-soft";
    const sz = { minHeight: 44, padding: "8px 12px", fontSize: 13 } as const;
    return (
      <>
        <button type="button" className={cls} style={sz} onClick={() => setForm({ eq: e })}>
          <PencilSimple weight="bold" size={15} />{t("edit")}
        </button>
        {/* Same three slots on every row so the columns line up: Edit · Print QR · (De|Re)activate. */}
        {off ? (
          <button type="button" className={cls} style={sz} disabled>
            <QrCode weight="bold" size={15} />{t("qr")}
          </button>
        ) : (
          <Link className={cls} style={sz} href={`/admin/equipment/${e.id}/qr`}><QrCode weight="bold" size={15} />{t("qr")}</Link>
        )}
        {off ? (
          <button type="button" className="btn btn-ghost" style={{ ...sz, minWidth: 120, justifyContent: "flex-start" }} disabled={busy === e.id} onClick={() => void reactivate(e)}>
            <ArrowCounterClockwise weight="bold" size={15} />{t("reactivate")}
          </button>
        ) : (
          <button type="button" className="btn btn-ghost" disabled={busy === e.id} onClick={() => setDeact({ eq: e, phase: "confirm" })}
            style={{ ...sz, minWidth: 120, justifyContent: "flex-start", color: "var(--color-accent-2-800)" }}>
            <Prohibit weight="bold" size={15} />{t("deactivate")}
          </button>
        )}
      </>
    );
  };

  const addBtn = (
    <button type="button" className="btn btn-primary" onClick={() => setForm({ eq: null })}>
      <Plus weight="bold" size={16} />{t("add")}
    </button>
  );

  const badge = (e: EquipmentView) => (
    <span className="code-badge" aria-hidden style={{ background: "var(--color-field)" }}>{e.code}</span>
  );
  const dim = (e: EquipmentView) => (e.status === "inactive" ? { color: "var(--color-neutral-700)" } : undefined);

  return (
    <main className="flex px-4 pt-2 pb-28 md:px-8 md:pt-2 md:pb-10" style={{ flexDirection: "column", gap: 18 }}>
      <h1 className="sr-only">{t("eqTitle")}</h1>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        {tabs}
        <div className="w-full md:w-auto md:ml-auto" style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {equipment.length > 0 && <div style={{ flex: "1 1 auto", minWidth: 0 }}><SearchBox label={t("search")} onSearch={setQ} /></div>}
          {addBtn}
        </div>
      </div>

      {equipment.length > 0 && (
        <dl className="grid grid-cols-2 md:grid-cols-4" style={{ gap: 12, margin: 0 }}>
          {([
            [stats.total, t("statTotal")],
            [stats.active, t("statActive")],
            [stats.maintenance, t("statMaint")],
            [stats.week, t("statWeek")],
          ] as const).map(([n, label]) => (
            <div key={label} style={{ display: "flex", flexDirection: "column-reverse", background: "var(--color-surface)", borderRadius: 16, padding: "14px 16px", boxShadow: "var(--shadow-sm)" }}>
              <dt style={{ fontSize: 13, color: "var(--muted)" }}>{label}</dt>
              <dd className="tabular" style={{ margin: 0, fontSize: 26, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.2 }}>{n}</dd>
            </div>
          ))}
        </dl>
      )}

      {equipment.length === 0 ? (
        <div className="card" style={{ alignItems: "flex-start", padding: "var(--space-8) var(--space-6)", maxWidth: 560 }}>
          <Flask weight="duotone" size={44} style={{ color: "var(--color-accent)" }} aria-hidden />
          <h2 style={{ fontSize: 22, margin: 0 }}>{t("emptyT")}</h2>
          <p style={{ fontSize: 15, color: "var(--muted)", margin: 0 }}>{t("emptyHint")}</p>
          <div style={{ marginTop: "var(--space-2)" }}>{addBtn}</div>
        </div>
      ) : rows.length === 0 ? (
        <p style={{ color: "var(--muted)" }}>{t("noMatch", { q })}</p>
      ) : (
        <>
          {/* desktop table */}
          <div className="table-card hidden md:block">
            <table className="table" style={{ minWidth: 860 }}>
              <thead>
                <tr>
                  <th>{t("instrument")}</th>
                  <th>{t("location")}</th>
                  <th>{t("rules")}</th>
                  <th>{t("status")}</th>
                  <th style={{ textAlign: "right" }}>{t("actions")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id}>
                    <td style={dim(e)}>
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        {badge(e)}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, lineHeight: 1.3 }}>{name(e)}</div>
                          {e.model && <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{e.model}</div>}
                        </div>
                      </div>
                    </td>
                    <td style={dim(e)}>{e.location}</td>
                    <td style={dim(e)}>{rules(e)}</td>
                    <td>{statusTag(e)}</td>
                    <td style={{ textAlign: "right" }}>
                      <div style={{ display: "inline-flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 6 }}>{actions(e)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* phone cards */}
          <ul className="flex md:hidden" style={{ listStyle: "none", margin: 0, padding: 0, flexDirection: "column", gap: 12 }}>
            {rows.map((e) => (
              <li key={e.id} className="card" style={{ gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, ...dim(e) }}>
                  {badge(e)}
                  <div style={{ minWidth: 0 }}>
                    <div className="card-title">{name(e)}</div>
                    {e.model && <div style={{ fontSize: 13, color: "var(--muted)" }}>{e.model}</div>}
                  </div>
                </div>
                <div style={{ fontSize: 14, display: "flex", flexDirection: "column", gap: 2, ...dim(e) }}>
                  {e.location && <span>{e.location}</span>}
                  <span>{rules(e)}</span>
                </div>
                {statusTag(e)}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>{actions(e)}</div>
              </li>
            ))}
          </ul>
        </>
      )}

      {form && (
        <EquipmentForm
          equipment={form.eq}
          future={form.eq ? future[form.eq.id] ?? 0 : 0}
          tz={tz}
          locale={locale}
          onClose={() => setForm(null)}
          onDone={(msg) => {
            setForm(null);
            toast.show(msg);
          }}
        />
      )}

      {deact?.phase === "confirm" && (
        <DeactivateDialog
          name={name(deact.eq)}
          future={future[deact.eq.id] ?? 0}
          busy={busy === deact.eq.id}
          error={deact.error}
          onCancel={() => setDeact(null)}
          onConfirm={() => void deactivate()}
        />
      )}
      {deact?.phase === "done" && (
        <Modal title={t("deactDoneT", { name: name(deact.eq) })} onClose={() => setDeact(null)} closeLabel={t("close")}
          footer={<button type="button" className="btn btn-primary" onClick={() => setDeact(null)}>{t("done")}</button>}
        >
          <p style={{ margin: 0 }}>{deact.remaining ? t("deactDoneFuture", { n: deact.remaining }) : t("deactNone")}</p>
        </Modal>
      )}
      {toast.node}
    </main>
  );
}
