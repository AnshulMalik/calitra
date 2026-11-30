"use client";
import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckCircle, Info, Printer, Prohibit, Translate, UploadSimple, Wrench } from "@phosphor-icons/react";
import { api, ApiError, errorCode } from "@/lib/client-api";
import { dayKey, formatDuration, zonedToUtc, type Locale } from "@/lib/time";
import type { EquipmentStatus } from "@/lib/types";
import type { EquipmentView } from "@/lib/views";
import { FormError, imeGuard, joinList, Modal } from "./ui";
import { DeactivateDialog } from "./DeactivateDialog";

const STEPS = [5, 10, 15, 20, 30, 60];
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_MAX = 4 * 1024 * 1024;

type Fields = {
  code: string; model: string;
  min: string; max: string; step: string; adv: string; back: string;
};

/** Text fields the server translates; the admin edits them in their own language only. */
const TEXT_KEYS = ["name", "description", "usage_notes", "area", "location", "maintenance_note"] as const;
type TextKey = (typeof TEXT_KEYS)[number];
type Texts = Record<TextKey, string>;
const MULTILINE: ReadonlySet<TextKey> = new Set(["description", "usage_notes", "maintenance_note"]);

function textsOf(eq: EquipmentView | null): Texts {
  return Object.fromEntries(TEXT_KEYS.map((k) => [k, eq?.[k] ?? ""])) as Texts;
}

function initial(eq: EquipmentView | null, tz: string): Fields {
  const s = (v: string | null | undefined) => v ?? "";
  return {
    code: s(eq?.code), model: s(eq?.model),
    min: String(eq?.min_slot_minutes ?? 30),
    max: String(eq?.max_slot_minutes ?? 240),
    step: String(eq?.slot_step_minutes ?? 30),
    adv: eq ? (eq.advance_days == null ? "" : String(eq.advance_days)) : "14",
    back: eq?.maintenance_until ? dayKey(new Date(eq.maintenance_until), tz) : "",
  };
}

const posInt = (v: string) => /^\d+$/.test(v.trim()) && Number(v) > 0;

/**
 * FR-2.1 add / FR-2.2 edit / FR-2.3–2.4 status. Text fields are written once,
 * in the admin's own language; the server translates them for everyone else.
 * Only changed fields are sent. After adding, offers "Print QR" (FR-2.5).
 */
export function EquipmentForm({
  equipment, future, tz, locale, onClose, onDone,
}: {
  equipment: EquipmentView | null;
  future: number;
  tz: string;
  locale: Locale;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const t = useTranslations("adm");
  const te = useTranslations("errors");
  const router = useRouter();
  const uid = useId();
  // Once created, the form edits that row: a retry never inserts twice.
  const [saved, setSaved] = useState<EquipmentView | null>(equipment);
  const [v, setV] = useState<Fields>(() => initial(equipment, tz));
  const [text, setText] = useState<Texts>(() => textsOf(equipment));
  // What the server holds, to send only what changed.
  const [base, setBase] = useState<{ v: Fields; text: Texts }>(() => ({ v: initial(equipment, tz), text: textsOf(equipment) }));
  const [notice, setNotice] = useState<string | null>(null);
  const [status, setStatus] = useState<EquipmentStatus>((equipment?.status as EquipmentStatus) ?? "active");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [created, setCreated] = useState<EquipmentView | null>(null);
  const [deactivated, setDeactivated] = useState<{ name: string; n: number } | null>(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setV((p) => ({ ...p, [k]: e.target.value }));

  const fieldMsg = (f: string): string => {
    if (f === "name") return t("errName");
    if (f === "code") return t("errCode");
    if (f === "max_slot_minutes") return t("errMax");
    if (f === "min_slot_minutes" || f === "advance_days") return t("errNumber");
    return t("errField");
  };

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!text.name.trim()) e.name = t("errName");
    if (!v.code.trim()) e.code = t("errCode");
    if (!posInt(v.min)) e.min_slot_minutes = t("errNumber");
    if (!posInt(v.max)) e.max_slot_minutes = t("errNumber");
    else if (posInt(v.min) && Number(v.max) < Number(v.min)) e.max_slot_minutes = t("errMax");
    if (v.adv.trim() && !posInt(v.adv)) e.advance_days = t("errNumber");
    return e;
  }

  const wasInactive = saved?.status === "inactive";
  const goingInactive = status === "inactive" && !wasInactive;
  const maint = status === "maintenance";
  // Off maintenance, the server clears the maintenance note itself.
  const textKeys = TEXT_KEYS.filter((k) => k !== "maintenance_note" || maint);
  const changedText = textKeys.filter((k) => text[k].trim() !== base.text[k].trim());

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const local = validate();
    setErrs(local);
    setGeneral(null);
    if (Object.keys(local).length) return;
    if (file && (!PHOTO_TYPES.includes(file.type) || file.size > PHOTO_MAX)) {
      setErrs({ photo: t("photoInvalid") });
      return;
    }
    if (goingInactive && saved) setConfirmOff(true);
    else void save();
  }

  /** Request body: everything for a new row, only what changed for an existing one. */
  function buildBody(): Record<string, unknown> {
    const b = base.v;
    const all = !saved;
    const body: Record<string, unknown> = {};
    for (const k of changedText) body[k] = text[k].trim();
    if (all || v.code.trim() !== b.code.trim()) body.code = v.code.trim();
    if (all || v.model.trim() !== b.model.trim()) body.model = v.model.trim();
    if (all || v.min !== b.min) body.min_slot_minutes = Number(v.min);
    if (all || v.max !== b.max) body.max_slot_minutes = Number(v.max);
    if (all || v.step !== b.step) body.slot_step_minutes = Number(v.step);
    if (all || v.adv.trim() !== b.adv.trim()) body.advance_days = v.adv.trim() ? Number(v.adv) : null;
    const statusChanged = all || status !== saved.status;
    if (statusChanged) body.status = status;
    if (statusChanged || (maint && v.back !== b.back)) {
      body.maintenance_until = maint && v.back ? zonedToUtc(v.back, 0, tz).toISOString() : null;
    }
    return body;
  }

  async function save() {
    setBusy(true);
    const body = buildBody();
    let row = saved;
    let futureLeft = future;
    let untranslated: string[] = [];
    let sent = false;
    try {
      if (row && Object.keys(body).length) {
        const r = await api<{ equipment: EquipmentView; futureBookings?: number; untranslated?: string[] }>(`/api/admin/equipment/${row.id}`, { method: "PATCH", body });
        row = r.equipment;
        futureLeft = r.futureBookings ?? future;
        untranslated = r.untranslated ?? [];
        sent = true;
      } else if (!row) {
        const r = await api<{ equipment: EquipmentView; untranslated?: string[] }>("/api/admin/equipment", { method: "POST", body });
        row = r.equipment;
        untranslated = r.untranslated ?? [];
        sent = true;
      }
      setSaved(row);
      // Re-baseline on what was stored, so a retry resends nothing stale.
      setText(textsOf(row));
      setV(initial(row, tz));
      setBase({ v: initial(row, tz), text: textsOf(row) });
    } catch (err) {
      setBusy(false);
      setConfirmOff(false);
      const fields = err instanceof ApiError ? err.fields : undefined;
      if (fields?.length) {
        const m: Record<string, string> = {};
        for (const f of fields) m[f] = fieldMsg(f);
        setErrs(m);
      }
      setGeneral(te(errorCode(err)));
      return;
    }
    if (!row) return;

    // A retry that only re-uploads the photo keeps the earlier notice.
    const warn = sent ? untranslatedNotice(untranslated) : notice;
    setNotice(warn);

    if (file) {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/admin/equipment/${row.id}/photo`, { method: "POST", body: fd }).catch(() => null);
      if (!res?.ok) {
        setBusy(false);
        setConfirmOff(false);
        setGeneral(t("photoFailed"));
        router.refresh();
        return;
      }
      setFile(null);
    }

    setBusy(false);
    setConfirmOff(false);
    router.refresh();
    if (!equipment && !created) setCreated(row);
    else if (goingInactive) setDeactivated({ name: row.name, n: futureLeft });
    else onDone(warn ?? t("savedT"));
  }

  /** "Saved. Description and Location couldn’t be translated right now, …" (null when all were translated). */
  function untranslatedNotice(keys: string[]): string | null {
    const ks = TEXT_KEYS.filter((k) => keys.includes(k));
    if (!ks.length) return null;
    return t("untranslated", { fields: joinList(ks.map((k) => t(`fld.${k}`)), locale) });
  }

  // ── after adding: offer the QR label straight away (FR-2.5) ──
  if (created) {
    const name = created.name;
    return (
      <Modal title={t("createdT", { name })} onClose={onClose} closeLabel={t("close")}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose}>{t("done")}</button>
            <Link className="btn btn-primary" href={`/admin/equipment/${created.id}/qr`}>
              <Printer weight="duotone" size={18} />
              {t("printNow")}
            </Link>
          </>
        }
      >
        <p style={{ display: "flex", gap: 8, alignItems: "flex-start", margin: 0 }}>
          <CheckCircle weight="duotone" size={22} style={{ flex: "none", color: "var(--color-accent-700)" }} aria-hidden />
          {t("createdHint")}
        </p>
        {notice && <p role="status" style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>{notice}</p>}
      </Modal>
    );
  }

  if (deactivated) {
    return (
      <Modal title={t("deactDoneT", { name: deactivated.name })} onClose={onClose} closeLabel={t("close")}
        footer={<button type="button" className="btn btn-primary" onClick={onClose}>{t("done")}</button>}
      >
        <p style={{ margin: 0 }}>{deactivated.n > 0 ? t("deactDoneFuture", { n: deactivated.n }) : t("deactNone")}</p>
        {notice && <p role="status" style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>{notice}</p>}
      </Modal>
    );
  }

  const err = (k: string) =>
    errs[k] ? <span id={`${uid}-${k}-e`} className="field-error">{errs[k]}</span> : null;
  const inv = (k: string) => (errs[k] ? { "aria-invalid": true as const, "aria-describedby": `${uid}-${k}-e` } : {});

  const textField = (k: TextKey, label: string, hint?: string) => {
    const common = {
      id: `${uid}-${k}`,
      className: "input input-soft",
      value: text[k],
      autoComplete: "off",
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText((p) => ({ ...p, [k]: e.target.value })),
      ...inv(k),
    };
    return (
      <div className="field">
        <label htmlFor={`${uid}-${k}`}>{label}</label>
        {MULTILINE.has(k) ? <textarea {...common} rows={3} /> : <input {...common} onKeyDown={imeGuard} />}
        {err(k)}
        {hint && <span className="field-hint">{hint}</span>}
      </div>
    );
  };
  const translating = busy && changedText.length > 0;

  const section = (title: string, children: React.ReactNode) => (
    <section style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
      <h3 style={{ fontSize: 17, margin: 0 }}>{title}</h3>
      {children}
    </section>
  );

  const num = (k: "min" | "max" | "adv", apiKey: string, label: string, unit: string, hint?: string) => (
    <div className="field">
      <label htmlFor={`${uid}-${k}`}>{label}</label>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <input id={`${uid}-${k}`} className="input input-soft tabular" type="number" inputMode="numeric" min={1} step={1}
          value={v[k]} onChange={set(k)} style={{ width: 96 }} {...inv(apiKey)} />
        <span style={{ fontSize: 14 }}>{unit}</span>
      </div>
      {err(apiKey)}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );

  const minN = posInt(v.min) ? Number(v.min) : null;
  const maxN = posInt(v.max) ? Number(v.max) : null;
  const statusOpts: { k: EquipmentStatus; label: string; Icon: typeof CheckCircle }[] = [
    { k: "active", label: t("active"), Icon: CheckCircle },
    { k: "maintenance", label: t("maintenance"), Icon: Wrench },
    { k: "inactive", label: t("inactive"), Icon: Prohibit },
  ];
  const photoSrc = preview ?? saved?.photo_url ?? null;

  return (
    <>
      <Modal
        variant="panel"
        title={saved ? t("editTitle") : t("addTitle")}
        onClose={onClose}
        busy={busy}
        closeLabel={t("close")}
        footer={
          <>
            {saved && (
              <Link className="btn btn-secondary" href={`/admin/equipment/${saved.id}/qr`}>
                <Printer weight="duotone" size={16} />
                {t("qr")}
              </Link>
            )}
            <span style={{ marginLeft: "auto" }} />
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>{t("cancel")}</button>
            <button type="submit" form={`${uid}-form`} className="btn btn-primary" disabled={busy} aria-busy={busy}>
              {busy ? (translating ? t("translating") : t("saving")) : saved ? t("save") : t("create")}
            </button>
          </>
        }
      >
        <form id={`${uid}-form`} onSubmit={onSubmit} noValidate style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)", paddingTop: "var(--space-2)" }}>
          <p style={{ fontSize: 13, color: "var(--muted)", display: "flex", gap: 6, alignItems: "flex-start", margin: 0 }}>
            <Translate weight="duotone" size={16} style={{ flex: "none", marginTop: 2, color: "var(--color-accent-700)" }} aria-hidden />
            {t("oneLang")}
          </p>

          {section(t("sectionBasics"), (
            <>
              {textField("name", t("fld.name"))}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(160px, 100%), 1fr))", gap: "var(--space-3)" }}>
                <div className="field">
                  <label htmlFor={`${uid}-code`}>{t("code")}</label>
                  <input id={`${uid}-code`} className="input input-soft" value={v.code} onChange={set("code")} onKeyDown={imeGuard} autoCapitalize="characters" {...inv("code")} />
                  {err("code")}
                </div>
                <div className="field">
                  <label htmlFor={`${uid}-model`}>{t("model")}</label>
                  <input id={`${uid}-model`} className="input input-soft" value={v.model} onChange={set("model")} onKeyDown={imeGuard} {...inv("model")} />
                  {err("model")}
                </div>
              </div>
              {textField("description", t("fld.description"))}
              {textField("usage_notes", t("fld.usage_notes"), t("notesHint"))}
            </>
          ))}

          {section(t("sectionWhere"), (
            <>
              {textField("area", t("fld.area"), t("areaHint"))}
              {textField("location", t("fld.location"), t("locHint"))}
            </>
          ))}

          <section className="field">
            <label htmlFor={`${uid}-photo`}>{t("photo")}</label>
            <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "stretch", flexWrap: "wrap" }}>
              {photoSrc ? (
                // eslint-disable-next-line @next/next/no-img-element -- local preview / storage URL
                <img src={photoSrc} alt="" style={{ width: 160, height: 110, objectFit: "cover", borderRadius: "var(--radius-md)", flex: "none" }} />
              ) : (
                <div className="photo-placeholder" aria-hidden style={{ width: 160, minHeight: 110, flex: "none", borderRadius: "var(--radius-md)", display: "flex", alignItems: "flex-end", padding: "6px 8px" }}>
                  <span style={{ fontSize: 11, color: "var(--color-neutral-800)" }}>{v.code}</span>
                </div>
              )}
              <label
                htmlFor={`${uid}-photo`}
                style={{ flex: "1 1 200px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, border: "1.5px dashed var(--color-neutral-400)", borderRadius: "var(--radius-md)", padding: "var(--space-3)", textAlign: "center", cursor: "pointer", minHeight: 110 }}
              >
                <UploadSimple weight="duotone" size={24} style={{ color: "var(--color-accent-700)" }} aria-hidden />
                <span style={{ fontSize: 14, color: "var(--color-accent-700)" }}>{photoSrc ? t("changePhoto") : t("upload")}</span>
                <span style={{ fontSize: 12, color: "var(--muted)" }}>{t("uploadHint")}</span>
              </label>
              <input
                id={`${uid}-photo`}
                type="file"
                accept={PHOTO_TYPES.join(",")}
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setErrs((p) => ({ ...p, photo: f && (!PHOTO_TYPES.includes(f.type) || f.size > PHOTO_MAX) ? t("photoInvalid") : "" }));
                  setFile(f);
                }}
              />
            </div>
            {errs.photo && <span className="field-error" role="alert">{errs.photo}</span>}
          </section>

          {section(t("sectionRules"), (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(170px, 100%), 1fr))", gap: "var(--space-3)" }}>
                {num("min", "min_slot_minutes", t("minB"), t("minUnit"), minN ? formatDuration(minN, locale) : undefined)}
                {num("max", "max_slot_minutes", t("maxB"), t("minUnit"), maxN ? formatDuration(maxN, locale) : undefined)}
                <div className="field">
                  <label htmlFor={`${uid}-step`}>{t("stepB")}</label>
                  <select id={`${uid}-step`} className="input input-soft" value={v.step} onChange={set("step")} {...inv("slot_step_minutes")}>
                    {STEPS.map((s) => <option key={s} value={s}>{formatDuration(s, locale)}</option>)}
                  </select>
                  {err("slot_step_minutes")}
                  <span className="field-hint">{t("stepHint")}</span>
                </div>
                {num("adv", "advance_days", t("advB"), t("days"), t("advHint"))}
              </div>
              {saved && (
                <p style={{ fontSize: 13, color: "var(--muted)", display: "flex", gap: 6, alignItems: "flex-start", margin: 0 }}>
                  <Info weight="duotone" size={16} style={{ flex: "none", marginTop: 2, color: "var(--color-accent-700)" }} aria-hidden />
                  {t("rulesNote")}
                </p>
              )}
            </>
          ))}

          {section(t("sectionStatus"), (
            <>
              <div className="seg" role="radiogroup" aria-label={t("sectionStatus")} style={{ alignSelf: "flex-start", flexWrap: "wrap" }}>
                {statusOpts.map(({ k, label, Icon }) => (
                  <button key={k} type="button" role="radio" aria-checked={status === k} className="seg-opt" onClick={() => setStatus(k)}>
                    <Icon weight="duotone" size={16} aria-hidden />
                    {label}
                  </button>
                ))}
              </div>
              {status === "maintenance" && (
                <>
                  <div className="field" style={{ maxWidth: 260 }}>
                    <label htmlFor={`${uid}-back`}>{t("maintBack")}</label>
                    <input id={`${uid}-back`} className="input input-soft" type="date" value={v.back} onChange={set("back")} {...inv("maintenance_until")} />
                    {err("maintenance_until")}
                    <span className="field-hint">{t("maintBackHint")}</span>
                  </div>
                  {textField("maintenance_note", t("optional", { field: t("fld.maintenance_note") }))}
                </>
              )}
              {status === "inactive" && (
                <p style={{ fontSize: 14, margin: 0 }}>
                  {t("inactiveHint")}
                  {saved && future > 0 && <> {t("deactFuture", { n: future })}</>}
                </p>
              )}
            </>
          ))}

          {notice && <p role="status" style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>{notice}</p>}
          <FormError>{general}</FormError>
        </form>
      </Modal>
      {confirmOff && saved && (
        <DeactivateDialog name={text.name.trim() || saved.name} future={future} busy={busy}
          onCancel={() => setConfirmOff(false)} onConfirm={() => void save()} />
      )}
    </>
  );
}
