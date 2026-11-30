"use client";
import { useTranslations } from "next-intl";
import { Prohibit } from "@phosphor-icons/react";
import { FormError, Modal } from "./ui";

/** FR-2.3 confirmation before deactivating an instrument. */
export function DeactivateDialog({
  name, future, busy, error, onCancel, onConfirm,
}: {
  name: string;
  future: number;
  busy: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("adm");
  return (
    <Modal
      title={t("deactTitle", { name })}
      onClose={onCancel}
      busy={busy}
      closeLabel={t("close")}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>{t("cancel")}</button>
          <button type="button" className="btn btn-danger" onClick={onConfirm} disabled={busy} aria-busy={busy}>
            <Prohibit weight="duotone" size={17} />
            {busy ? t("saving") : t("deactivate")}
          </button>
        </>
      }
    >
      <p style={{ margin: 0 }}>{t("deactBody")}</p>
      <p style={{ margin: 0, fontWeight: future > 0 ? 600 : 400 }}>{future > 0 ? t("deactFuture", { n: future }) : t("deactNone")}</p>
      <FormError>{error}</FormError>
    </Modal>
  );
}
