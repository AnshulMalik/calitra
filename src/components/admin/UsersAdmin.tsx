"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  ArrowCounterClockwise, CheckCircle, MinusCircle, PaperPlaneTilt, PencilSimple, Prohibit, UserPlus,
} from "@phosphor-icons/react";
import { api, ApiError, errorCode } from "@/lib/client-api";
import { LOCALES } from "@/i18n/locales";
import type { Locale } from "@/lib/time";
import type { Role } from "@/lib/types";
import type { UserView } from "@/lib/views";
import { compareShownUsers, FormError, imeGuard, matches, Modal, SearchBox, userInitials, useToast } from "./ui";

/** A user as the admin sees them: one language only, plus their upcoming-booking count. */
export type AdminUserRow = UserView & {
  /** Confirmed bookings that haven't started (what cancelFutureBookings cancels). */
  upcoming: number;
  /** Added but hasn't signed in yet: their invitation can be sent again. */
  pending: boolean;
};

type Filter = "all" | "active" | "inactive";

const isShownLocale = (l: string): l is Locale => (LOCALES as readonly string[]).includes(l);

/** Admin · Users: table on desktop, cards on phones. */
export function UsersAdmin({ users, meId, locale, defaultLang, tabs }: {
  users: AdminUserRow[]; meId: string; locale: Locale; defaultLang: Locale;
  /** The Equipment | Users switch (server-rendered). */
  tabs: React.ReactNode;
}) {
  const t = useTranslations("adm");
  const te = useTranslations("errors");
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [adding, setAdding] = useState(false);
  const [deact, setDeact] = useState<AdminUserRow | null>(null);
  const [renaming, setRenaming] = useState<AdminUserRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [roleOverride, setRoleOverride] = useState<Record<string, string>>({});

  const roleOf = (u: AdminUserRow) => roleOverride[u.id] ?? u.role;
  const sorted = [...users].sort(compareShownUsers(locale));
  const rows = sorted.filter(
    (u) =>
      (filter === "all" || (filter === "active" ? u.is_active : !u.is_active)) &&
      matches(q, u.name, u.name_furigana, u.email),
  );
  const activeCount = users.filter((u) => u.is_active).length;
  const activeAdmins = users.filter((u) => u.is_active && roleOf(u) === "admin").length;
  // FR-6.4: the server refuses too (LAST_ADMIN); this just avoids the dead end.
  const locked = (u: AdminUserRow) => u.id === meId && activeAdmins <= 1;

  async function changeRole(u: AdminUserRow, role: Role) {
    setBusy(u.id);
    setRoleOverride((p) => ({ ...p, [u.id]: role }));
    try {
      await api(`/api/admin/users/${u.id}`, { method: "PATCH", body: { role } });
      toast.show(t("roleChanged", { name: u.name, role: role === "admin" ? t("admin") : t("member") }));
      router.refresh();
    } catch (err) {
      setRoleOverride((p) => {
        const n = { ...p };
        delete n[u.id];
        return n;
      });
      toast.show(te(errorCode(err)));
    } finally {
      setBusy(null);
    }
  }

  async function resendInvite(u: AdminUserRow) {
    setBusy(u.id);
    try {
      await api(`/api/admin/users/${u.id}/invite`, { method: "POST" });
      toast.show(t("inviteResent", { email: u.email }));
    } catch (err) {
      toast.show(te(errorCode(err)));
    } finally {
      setBusy(null);
    }
  }

  async function reactivate(u: AdminUserRow) {
    setBusy(u.id);
    try {
      await api(`/api/admin/users/${u.id}`, { method: "PATCH", body: { is_active: true } });
      toast.show(t("userReactivated", { name: u.name }));
      router.refresh();
    } catch (err) {
      toast.show(te(errorCode(err)));
    } finally {
      setBusy(null);
    }
  }

  const avatar = (u: AdminUserRow) => (
    <span aria-hidden style={{
      width: 36, height: 36, flex: "none", borderRadius: "50%", display: "grid", placeItems: "center", fontSize: 12.5, fontWeight: 600,
      background: u.is_active ? "var(--color-accent-100)" : "var(--color-neutral-200)",
      color: u.is_active ? "var(--color-accent-700)" : "var(--color-neutral-700)",
    }}>
      {userInitials(u)}
    </span>
  );

  const nameBlock = (u: AdminUserRow) => (
    <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
      {avatar(u)}
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 600, lineHeight: 1.3, display: "flex", flexWrap: "wrap", gap: "2px 8px", alignItems: "center" }}>
          {u.name}
          {u.id === meId && <span className="tag tag-outline" style={{ fontSize: 11, padding: "0 7px" }}>{t("you")}</span>}
          {!u.is_active && (
            <span className="tag tag-neutral" style={{ fontSize: 11.5, padding: "1px 8px" }}>
              <MinusCircle weight="bold" size={12} aria-hidden />{t("userInactive")}
            </span>
          )}
          {u.is_active && u.pending && (
            <span className="tag tag-neutral" style={{ fontSize: 11.5, padding: "1px 8px" }} title={t("notJoinedHint")}>
              <PaperPlaneTilt weight="bold" size={12} aria-hidden />{t("notJoined")}
            </span>
          )}
        </div>
        <div style={{ fontSize: 12.5, color: "var(--muted)", wordBreak: "break-all" }}>{u.email}</div>
      </div>
    </div>
  );

  /** Role as a pill (dark for admins) that is also the control to change it. */
  const roleControl = (u: AdminUserRow) => {
    const admin = roleOf(u) === "admin";
    const off = locked(u) || busy === u.id || !u.is_active;
    return (
      <select
        className="input"
        style={{
          width: "auto", minHeight: 44, padding: "0 32px 0 14px", fontSize: 13, fontWeight: 600, borderRadius: 999, borderColor: "transparent",
          backgroundColor: admin ? "var(--color-text)" : "var(--color-neutral-200)",
          color: admin ? "#fff" : "var(--color-neutral-800)",
          backgroundPosition: "calc(100% - 17px) 50%, calc(100% - 12px) 50%",
          cursor: off ? "not-allowed" : "pointer", opacity: 1,
        }}
        aria-label={t("roleOf", { name: u.name })}
        title={locked(u) ? t("lastAdminHint") : undefined}
        value={roleOf(u)}
        disabled={off}
        onChange={(e) => void changeRole(u, e.target.value as Role)}
      >
        <option value="member">{t("member")}</option>
        <option value="admin">{t("admin")}</option>
      </select>
    );
  };

  const sz = { minHeight: 44, padding: "8px 12px", fontSize: 13 } as const;
  const editName = (u: AdminUserRow) => (
    <button type="button" className="btn btn-soft" style={sz} disabled={busy === u.id}
      onClick={() => setRenaming(u)}>
      <PencilSimple weight="bold" size={15} />{t("edit")}<span className="sr-only"> {u.name}</span>
    </button>
  );

  const resend = (u: AdminUserRow) =>
    u.is_active && u.pending ? (
      <button type="button" className="btn btn-soft" style={sz} disabled={busy === u.id} onClick={() => void resendInvite(u)}>
        <PaperPlaneTilt weight="bold" size={15} />{t("resendInvite")}<span className="sr-only"> {u.name}</span>
      </button>
    ) : null;

  const toggle = (u: AdminUserRow) =>
    u.is_active ? (
      <button type="button" className="btn btn-danger" style={sz}
        disabled={locked(u) || busy === u.id} title={locked(u) ? t("lastAdminHint") : undefined} onClick={() => setDeact(u)}>
        <Prohibit weight="bold" size={15} />{t("deactivate")}
      </button>
    ) : (
      <button type="button" className="btn btn-secondary" style={{ ...sz, color: "var(--color-accent-700)" }}
        disabled={busy === u.id} onClick={() => void reactivate(u)}>
        <ArrowCounterClockwise weight="bold" size={15} />{t("reactivate")}
      </button>
    );

  const langName = (l: string) => (isShownLocale(l) ? t(`langName.${l}`) : l);
  const meLocked = users.some((u) => locked(u));
  const counts: Record<Filter, number> = { all: users.length, active: activeCount, inactive: users.length - activeCount };
  const dim = (u: AdminUserRow) => (u.is_active ? undefined : { color: "var(--color-neutral-700)" });

  return (
    <main className="flex px-4 pt-2 pb-28 md:px-8 md:pt-2 md:pb-10" style={{ flexDirection: "column", gap: 18 }}>
      <h1 className="sr-only">{t("usersTitle")}</h1>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        {tabs}
        <div role="group" aria-label={t("filterLabel")} style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {([["all", t("all")], ["active", t("userActive")], ["inactive", t("userInactive")]] as const).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={filter === k} className="chip" style={{ minHeight: 44, paddingInline: 14 }} onClick={() => setFilter(k)}>
              {label}
              <span className="tabular" style={{ fontWeight: 500, opacity: 0.85 }}>{counts[k]}</span>
            </button>
          ))}
        </div>
        <div className="w-full md:w-auto md:ml-auto" style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <div style={{ flex: "1 1 auto", minWidth: 0 }}><SearchBox label={t("searchUsers")} onSearch={setQ} width={260} /></div>
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
            <UserPlus weight="bold" size={16} />{t("addUser")}
          </button>
        </div>
      </div>

      {meLocked && <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>{t("lastAdminHint")}</p>}

      {rows.length === 0 ? (
        <p style={{ color: "var(--muted)" }}>{t("noUsers")}</p>
      ) : (
        <>
          <div className="table-card hidden md:block">
            <table className="table" style={{ minWidth: 860 }}>
              <thead>
                <tr>
                  <th>{t("userName")}</th>
                  <th>{t("role")}</th>
                  <th>{t("language")}</th>
                  <th>{t("upcoming")}</th>
                  <th style={{ textAlign: "right" }}>{t("actions")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id}>
                    <td style={dim(u)}>{nameBlock(u)}</td>
                    <td>{roleControl(u)}</td>
                    <td style={{ whiteSpace: "nowrap", ...dim(u) }}>{langName(u.preferred_language)}</td>
                    <td className="tabular" style={dim(u)}>{u.upcoming || "—"}</td>
                    <td style={{ textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>{resend(u)}{editName(u)}{toggle(u)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex md:hidden" style={{ listStyle: "none", margin: 0, padding: 0, flexDirection: "column", gap: 12 }}>
            {rows.map((u) => (
              <li key={u.id} className="card" style={{ gap: 12 }}>
                <div style={dim(u)}>{nameBlock(u)}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", fontSize: 13.5, color: "var(--muted)" }}>
                  <span>{langName(u.preferred_language)}</span>
                  <span>{t("upcomingN", { n: u.upcoming })}</span>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, justifyContent: "space-between" }}>
                  {roleControl(u)}
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {resend(u)}
                    {editName(u)}
                    {toggle(u)}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {adding && <AddUserDialog defaultLang={defaultLang} locale={locale} onClose={() => setAdding(false)} onAdded={() => router.refresh()} />}
      {renaming && (
        <EditNameDialog
          user={renaming}
          locale={locale}
          onClose={() => setRenaming(null)}
          onDone={(msg) => {
            setRenaming(null);
            toast.show(msg);
            router.refresh();
          }}
        />
      )}
      {deact && (
        <DeactivateUserDialog
          user={deact}
          name={deact.name}
          onClose={() => setDeact(null)}
          onDone={(msg) => {
            setDeact(null);
            toast.show(msg);
            router.refresh();
          }}
        />
      )}
      {toast.node}
    </main>
  );
}

/** FR-6.3 deactivate, optionally cancelling the user's upcoming bookings. */
function DeactivateUserDialog({ user, name, onClose, onDone }: {
  user: AdminUserRow; name: string; onClose: () => void; onDone: (msg: string) => void;
}) {
  const t = useTranslations("adm");
  const te = useTranslations("errors");
  const [cancel, setCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = user.upcoming;

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ cancelled: number }>(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        body: { is_active: false, cancelFutureBookings: cancel && n > 0 },
      });
      onDone(r.cancelled > 0 ? t("userDeactCancelled", { name, n: r.cancelled }) : t("userDeactDone", { name }));
    } catch (err) {
      setError(te(errorCode(err)));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t("userDeactTitle", { name })}
      onClose={onClose}
      busy={busy}
      closeLabel={t("close")}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>{t("cancel")}</button>
          <button type="button" className="btn btn-danger" onClick={() => void confirm()} disabled={busy} aria-busy={busy}>
            <Prohibit weight="duotone" size={17} />{busy ? t("saving") : t("deactivate")}
          </button>
        </>
      }
    >
      <p style={{ margin: 0 }}>{t("userDeactBody")}</p>
      <p style={{ margin: 0, fontWeight: n > 0 ? 600 : 400 }}>{n > 0 ? t("userUpcoming", { n }) : t("userNoUpcoming")}</p>
      {n > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, cursor: "pointer" }}>
            <input type="checkbox" checked={cancel} onChange={(e) => setCancel(e.target.checked)} style={{ width: 20, height: 20, accentColor: "var(--color-accent)", flex: "none" }} />
            <span>{t("userCancelToo", { n })}</span>
          </label>
          <span className="field-hint" style={{ paddingLeft: 30 }}>{t("userCancelHint")}</span>
        </div>
      )}
      <FormError>{error}</FormError>
    </Modal>
  );
}

type NewUser = { name: string; name_furigana: string; email: string; role: Role; preferred_language: Locale };

/** Furigana is a Japanese reading: only asked for in the Japanese UI. */
const askFurigana = (locale: Locale) => locale === "ja";

/** FR-6.1 add a user and email them a sign-in link. Stays open for the next one (April intake). */
function AddUserDialog({ defaultLang, locale, onClose, onAdded }: {
  defaultLang: Locale; locale: Locale; onClose: () => void; onAdded: () => void;
}) {
  const t = useTranslations("adm");
  const te = useTranslations("errors");
  const uid = useId();
  const blank: NewUser = { name: "", name_furigana: "", email: "", role: "member", preferred_language: defaultLang };
  const [v, setV] = useState<NewUser>(blank);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const set = (k: keyof NewUser) => (e: React.ChangeEvent<HTMLInputElement>) => setV((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!v.name.trim()) local.name = t("errUserName");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) local.email = t("errEmail");
    setErrs(local);
    setGeneral(null);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      // The name is typed once, in the admin's language; the server translates it.
      const body: Record<string, unknown> = {
        name: v.name.trim(),
        email: v.email.trim(),
        role: v.role,
        preferred_language: v.preferred_language,
        invite: true,
      };
      if (askFurigana(locale) && v.name_furigana.trim()) body.name_furigana = v.name_furigana.trim();
      const r = await api<{ untranslated?: string[] }>("/api/admin/users", { method: "POST", body });
      setNotice(r.untranslated?.includes("name") ? t("untranslatedName") : null);
      setSentTo(v.email.trim().toLowerCase());
      onAdded();
    } catch (err) {
      const code = errorCode(err);
      const fields = err instanceof ApiError ? err.fields : undefined;
      if (code === "EMAIL_TAKEN") setErrs({ email: te("EMAIL_TAKEN") });
      else if (fields?.length) {
        const m: Record<string, string> = {};
        for (const f of fields) m[f] = f === "email" ? t("errEmail") : f === "name" ? t("errUserName") : t("errField");
        setErrs(m);
        setGeneral(te("VALIDATION"));
      } else setGeneral(te(code));
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <Modal title={t("invitedT", { email: sentTo })} onClose={onClose} closeLabel={t("close")}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose}>{t("done")}</button>
            <button type="button" className="btn btn-primary" onClick={() => { setV({ ...blank, role: v.role, preferred_language: v.preferred_language }); setNotice(null); setSentTo(null); }}>
              <UserPlus weight="duotone" size={17} />{t("addAnother")}
            </button>
          </>
        }
      >
        <p style={{ display: "flex", gap: 8, alignItems: "flex-start", margin: 0 }}>
          <CheckCircle weight="duotone" size={22} style={{ flex: "none", color: "var(--color-accent-700)" }} aria-hidden />
          {t("invitedHint")}
        </p>
        {notice && <p role="status" style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>{notice}</p>}
      </Modal>
    );
  }

  const err = (k: string) => (errs[k] ? <span id={`${uid}-${k}-e`} className="field-error">{errs[k]}</span> : null);
  const inv = (k: string) => (errs[k] ? { "aria-invalid": true as const, "aria-describedby": `${uid}-${k}-e` } : {});
  const text = (k: "name" | "name_furigana" | "email", label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}, hint?: string) => (
    <div className="field">
      <label htmlFor={`${uid}-${k}`}>{label}</label>
      <input id={`${uid}-${k}`} className="input input-soft" value={v[k]} onChange={set(k)} onKeyDown={imeGuard} {...extra} {...inv(k)} />
      {err(k)}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );

  return (
    <Modal
      title={t("addUser")}
      onClose={onClose}
      busy={busy}
      width={520}
      closeLabel={t("close")}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>{t("cancel")}</button>
          <button type="submit" form={`${uid}-form`} className="btn btn-primary" disabled={busy} aria-busy={busy}>
            <PaperPlaneTilt weight="duotone" size={17} />{busy ? t("translating") : t("invite")}
          </button>
        </>
      }
    >
      <form id={`${uid}-form`} onSubmit={submit} noValidate style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
        {text("name", t("userName"), { autoComplete: "off" }, t("userNameHint"))}
        {askFurigana(locale) && text("name_furigana", t("furiganaL"), { autoComplete: "off" }, t("furiganaHint"))}
        {text("email", t("email"), { type: "email", inputMode: "email", autoComplete: "off", autoCapitalize: "none", spellCheck: false })}
        <div className="field">
          <span className="field-label" id={`${uid}-role`}>{t("role")}</span>
          <div role="radiogroup" aria-labelledby={`${uid}-role`} style={{ display: "flex", gap: "var(--space-4)", flexWrap: "wrap" }}>
            {(["member", "admin"] as const).map((r) => (
              <label key={r} className="radio">
                <input type="radio" name={`${uid}-role`} checked={v.role === r} onChange={() => setV((p) => ({ ...p, role: r }))} />
                <span className="dot" />
                {r === "admin" ? t("admin") : t("member")}
              </label>
            ))}
          </div>
        </div>
        <div className="field">
          <span className="field-label" id={`${uid}-lang`}>{t("prefLang")}</span>
          <div className="seg" role="radiogroup" aria-labelledby={`${uid}-lang`} style={{ alignSelf: "flex-start", flexWrap: "wrap" }}>
            {LOCALES.map((l) => (
              <button key={l} type="button" role="radio" aria-checked={v.preferred_language === l} className="seg-opt"
                onClick={() => setV((p) => ({ ...p, preferred_language: l }))}>
                {t(`langName.${l}`)}
              </button>
            ))}
          </div>
        </div>
        <span style={{ fontSize: 13, color: "var(--muted)" }}>{t("inviteHint")}</span>
        <FormError>{general}</FormError>
      </form>
    </Modal>
  );
}

/** Correct a user's name, in the admin's own language (other languages follow on the server). */
function EditNameDialog({ user, locale, onClose, onDone }: {
  user: AdminUserRow; locale: Locale; onClose: () => void; onDone: (msg: string) => void;
}) {
  const t = useTranslations("adm");
  const te = useTranslations("errors");
  const uid = useId();
  const [name, setName] = useState(user.name);
  const [furigana, setFurigana] = useState(user.name_furigana ?? "");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameChanged = name.trim() !== user.name.trim();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!name.trim()) local.name = t("errUserName");
    setErrs(local);
    setGeneral(null);
    if (Object.keys(local).length) return;
    const body: Record<string, unknown> = {};
    if (nameChanged) body.name = name.trim();
    if (askFurigana(locale) && furigana.trim() !== (user.name_furigana ?? "").trim()) body.name_furigana = furigana.trim() || null;
    if (!Object.keys(body).length) return onClose();
    setBusy(true);
    try {
      const r = await api<{ user: UserView | null; untranslated?: string[] }>(`/api/admin/users/${user.id}`, { method: "PATCH", body });
      const shown = r.user?.name ?? name.trim();
      onDone(r.untranslated?.includes("name") ? t("untranslatedName") : t("nameSaved", { name: shown }));
    } catch (err) {
      const fields = err instanceof ApiError ? err.fields : undefined;
      if (fields?.includes("name")) setErrs({ name: t("errUserName") });
      setGeneral(te(errorCode(err)));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t("editNameT", { name: user.name })}
      onClose={onClose}
      busy={busy}
      width={480}
      closeLabel={t("close")}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>{t("cancel")}</button>
          <button type="submit" form={`${uid}-form`} className="btn btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? (nameChanged ? t("translating") : t("saving")) : t("save")}
          </button>
        </>
      }
    >
      <form id={`${uid}-form`} onSubmit={submit} noValidate style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
        <div className="field">
          <label htmlFor={`${uid}-name`}>{t("userName")}</label>
          <input id={`${uid}-name`} className="input input-soft" autoComplete="off" value={name}
            onChange={(e) => setName(e.target.value)} onKeyDown={imeGuard}
            {...(errs.name ? { "aria-invalid": true as const, "aria-describedby": `${uid}-name-e` } : {})} />
          {errs.name && <span id={`${uid}-name-e`} className="field-error">{errs.name}</span>}
          <span className="field-hint">{t("userNameHint")}</span>
        </div>
        {askFurigana(locale) && (
          <div className="field">
            <label htmlFor={`${uid}-furigana`}>{t("furiganaL")}</label>
            <input id={`${uid}-furigana`} className="input input-soft" autoComplete="off" value={furigana}
              onChange={(e) => setFurigana(e.target.value)} onKeyDown={imeGuard} />
            <span className="field-hint">{t("furiganaHint")}</span>
          </div>
        )}
        <FormError>{general}</FormError>
      </form>
    </Modal>
  );
}
