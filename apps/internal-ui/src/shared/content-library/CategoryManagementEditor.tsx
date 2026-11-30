import type { CSSProperties, ReactNode } from "react";

import { t } from "../../i18n";
import { FormField } from "../form-controls";
import { Button } from "../ui-controls";

export type CategoryEditorFields = {
  name: string;
  nameLabel: string;
  extraField?: ReactNode;
  busy: boolean;
  onChange: (name: string) => void;
  onCancel: () => void;
};

export function CategoryManagementEditor({
  fields, className = "", style, onSave,
}: {
  fields: CategoryEditorFields;
  className?: string;
  style?: CSSProperties;
  onSave: () => void;
}) {
  return (
    <form className={`content-category-editor ${className}`} style={style}
      onSubmit={(event) => { event.preventDefault(); if (!fields.busy && fields.name.trim()) onSave(); }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && event.target instanceof HTMLInputElement) {
          event.stopPropagation();
          fields.onCancel();
        }
      }}
    >
      <div className="content-category-editor-fields">
        <FormField autoFocus label={fields.nameLabel} value={fields.name} onChange={fields.onChange} disabled={fields.busy} />
        {fields.extraField}
      </div>
      <div className="content-category-editor-actions">
        <Button variant="secondary" onClick={fields.onCancel} disabled={fields.busy}>{t("common.cancel")}</Button>
        <Button variant="primary" type="submit" disabled={fields.busy || !fields.name.trim()}>{t("common.save")}</Button>
      </div>
    </form>
  );
}
