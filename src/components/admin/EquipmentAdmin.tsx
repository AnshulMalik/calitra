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
export function EquipmentAdmin({ equipment, future, tz, locale }: {
  equipment: EquipmentView[]; future: Record<string, number>; tz: string; locale: Locale;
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
  const activeCount = equipment.filter((e) => e.status !== "inactive").length;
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
      tag = <span className="tag tag-neutral"><Prohibit weight="duotone" size={14} aria-hidden />{t("inactive")}</span>;
    } else if (e.status === "maintenance") {
      tag = (
        <span className="tag tag-neutral">
          <Wrench weight="duotone" size={14} aria-hidden />
          {e.maintenance_until ? t("maintUntil", { d: formatDate(new Date(e.maintenance_until), locale, tz) }) : t("maintenance")}
        </span>
      );
    } else {
      tag = <span className="tag tag-accent"><CheckCircle weight="duotone" size={14} aria-hidden />{t("active")}</span>;
    }
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4 }}>
        {tag}
        {e.status === "inactive" && n > 0 && (
          <span className="tag tag-accent-2">
            <Warning weight="duotone" size={14} aria-hidden />
            {t("futureFlag", { n })}
          </span>
        )}
      </div>
    );
  };

  const actions = (e: EquipmentView, phone = false) => {
    const off = e.status === "inactive";
    const cls = phone ? "btn btn-secondary" : "btn btn-ghost";
    return (
      <>
        <button type="button" className={cls} onClick={() => setForm({ eq: e })}>
          <PencilSimple weight="duotone" size={16} />{t("edit")}
        </button>
        {off ? (
          <span className={cls} aria-disabled="true" role="link"><QrCode weight="duotone" size={16} />{t("qr")}</span>
        ) : (
          <Link className={cls} href={`/admin/equipment/${e.id}/qr`}><QrCode weight="duotone" size={16} />{t("qr")}</Link>
        )}
        {off ? (
          <button type="button" className={cls} disabled={busy === e.id} onClick={() => void reactivate(e)} style={phone ? undefined : { color: "var(--color-neutral-800)" }}>
            <ArrowCounterClockwise weight="duotone" size={16} />{t("reactivate")}
          </button>
        ) : (
          <button type="button" className={cls} disabled={busy === e.id} onClick={() => setDeact({ eq: e, phase: "confirm" })} style={phone ? undefined : { color: "var(--color-neutral-800)" }}>
            <Prohibit weight="duotone" size={16} />{t("deactivate")}
          </button>
        )}
      </>
    );
  };

  const addBtn = (
    <button type="button" className="btn btn-primary" onClick={() => setForm({ eq: null })}>
      <Plus weight="duotone" size={17} />{t("add")}
    </button>
  );

  return (
    <main className="flex px-4 pt-2 pb-8 md:px-8 md:pt-4" style={{ flexDirection: "column", gap: "var(--space-6)" }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: "var(--space-3) var(--space-4)", flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 2, marginRight: "auto" }}>
          <h1 className=" text-[30px] md:text-[36px]" style={{ margin: 0 }}>{t("eqTitle")}</h1>
          {equipment.length > 0 && <span style={{ fontSize: 14, color: "var(--muted)" }}>{t("count", { n: equipment.length, a: activeCount })}</span>}
        </div>
        {equipment.length > 0 && <SearchBox label={t("search")} onSearch={setQ} />}
        {addBtn}
      </div>

      {equipment.length === 0 ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "var(--space-2)", padding: "var(--space-8) 0", maxWidth: 480 }}>
          <Flask weight="duotone" size={48} style={{ color: "var(--color-neutral-700)" }} aria-hidden />
          <h2 style={{ fontSize: 24, margin: 0 }}>{t("emptyT")}</h2>
          <p style={{ fontSize: 15, color: "var(--muted)", margin: 0 }}>{t("emptyHint")}</p>
          <div style={{ marginTop: "var(--space-2)" }}>{addBtn}</div>
        </div>
      ) : rows.length === 0 ? (
        <p style={{ color: "var(--muted)" }}>{t("noMatch", { q })}</p>
      ) : (
        <>
          {/* desktop table */}
          <div className="hidden md:block">
          <table className="table">
            <thead>
              <tr>
                <th>{t("name")}</th>
                <th>{t("location")}</th>
                <th>{t("rules")}</th>
                <th>{t("status")}</th>
                <th style={{ textAlign: "right" }}>{t("actions")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => {
                const dim = e.status === "inactive" ? { color: "var(--color-neutral-700)" } : undefined;
                return (
                  <tr key={e.id}>
                    <td style={{ paddingBlock: "var(--space-3)", ...dim }}>
                      <div style={{ fontWeight: 600, fontSize: 15, lineHeight: 1.3 }}>{name(e)}</div>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>{[e.code, e.model].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td style={{ fontSize: 14, ...dim }}>{e.location}</td>
                    <td style={{ fontSize: 14, ...dim }}>{rules(e)}</td>
                    <td>{statusTag(e)}</td>
                    <td style={{ textAlign: "right" }}>
                      <div style={{ display: "inline-flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 2 }}>{actions(e)}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>

          {/* phone cards */}
          <ul className="flex md:hidden" style={{ listStyle: "none", margin: 0, padding: 0, flexDirection: "column", gap: "var(--space-3)" }}>
            {rows.map((e) => (
              <li key={e.id} className="card">
                <div style={e.status === "inactive" ? { color: "var(--color-neutral-700)" } : undefined}>
                  <div className="card-title">{name(e)}</div>
                  <div style={{ fontSize: 13, color: "var(--muted)" }}>{[e.code, e.model].filter(Boolean).join(" · ")}</div>
                  {e.location && <div style={{ fontSize: 14 }}>{e.location}</div>}
                  <div style={{ fontSize: 14 }}>{rules(e)}</div>
                </div>
                {statusTag(e)}
                <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>{actions(e, true)}</div>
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
