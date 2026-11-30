import { useRef, useState } from "react";

import { DecisionDialog } from "../DecisionDialog";
import { Button } from "../ui-controls";
import { t } from "../../i18n";

import "./logo-field.css";

export function LogoField({
  logoUrl,
  name,
  variant = "organization",
  disabled,
  saving,
  onUpload,
  onRemove,
}: {
  logoUrl: string | null;
  name: string;
  variant?: "organization" | "portal";
  disabled: boolean;
  saving: boolean;
  onUpload: (file: File) => void;
  onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);

  const isPortal = variant === "portal";
  return (
    <div className="logo-field">
      <div className="logo-field-preview">
        {logoUrl
          ? <img src={logoUrl} alt={t(isPortal ? "portals.logo_alt" : "admin.organization_logo_alt", { name })} />
          : <span>{name.trim().slice(0, 2).toUpperCase() || "CR"}</span>}
      </div>
      <div className="logo-field-copy">
        <strong>{t("admin.logo")}</strong>
        <span>{t(isPortal ? "portals.logo_hint" : "admin.png_jpeg_or_webp_up")}</span>
      </div>
      {!disabled && (
        <div className="logo-field-actions">
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onUpload(file);
              event.target.value = "";
            }}
          />
          <Button
            variant="secondary"
            disabled={saving}
            onClick={() => input.current?.click()}
          >{t("common.upload")}</Button>
          <button
            className="logo-field-remove"
            type="button"
            disabled={saving || !logoUrl}
            onClick={() => setConfirmingRemoval(true)}
          >{t("common.remove")}</button>
        </div>
      )}
      <DecisionDialog
        open={confirmingRemoval}
        onClose={() => setConfirmingRemoval(false)}
        tone="danger"
        icon="trash"
        title={t("admin.remove_logo")}
        description={t(isPortal ? "portals.logo_remove_description" : "admin.chatballs_mark_will_shown_menu")}
        actions={(
          <>
            <Button variant="secondary" onClick={() => setConfirmingRemoval(false)}>{t("common.cancel")}</Button>
            <Button
              variant="danger-outline"
              disabled={saving}
              onClick={() => {
                setConfirmingRemoval(false);
                onRemove();
              }}
            >{t("common.delete")}</Button>
          </>
        )}
      />
    </div>
  );
}
