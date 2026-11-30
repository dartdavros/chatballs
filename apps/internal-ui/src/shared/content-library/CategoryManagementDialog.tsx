import { Modal } from "antd";
import { useMemo, useState, type ReactNode } from "react";

import { SelectField } from "../form-controls";
import { DecisionDialog } from "../DecisionDialog";
import { Button } from "../ui-controls";
import { CategoryManagementEditor } from "./CategoryManagementEditor";
import { CategoryManagementRow } from "./CategoryManagementRow";
import {
  buildCategoryTree,
  planCategoryDrop,
  type CategoryDropPosition,
  type ManagedContentCategory,
  type ManagedContentCategoryNode,
} from "./categoryManagementModel";
import { t } from "../../i18n";

export type CategoryMutation = {
  name?: string;
  parentId?: number | null;
  sortOrder?: number;
  extraValue?: string;
};

export function CategoryManagementDialog({
  categories,
  createLabel = t("shared.create_category"),
  deleteDescription = t("shared.category_can_only_deleted_once"),
  extraField,
  indicatorLabel,
  nameLabel = t("shared.category_name"),
  renderIndicator,
  errorMessage = t("shared.could_not_change_categories"),
  onChanged,
  onClose,
  onCreate,
  onDelete,
  onUpdate,
  subtitle = t("shared.category_decides_placement_only_not"),
  title = t("shared.manage_categories"),
}: {
  categories: ManagedContentCategory[];
  createLabel?: string;
  deleteDescription?: string;
  errorMessage?: string;
  indicatorLabel?: string;
  nameLabel?: string;
  renderIndicator?: (category: ManagedContentCategoryNode) => ReactNode;
  extraField?: { label: string; options: Array<[string, string]>; defaultValue: string };
  onChanged: () => Promise<unknown>;
  onClose: () => void;
  onCreate: (input: Required<Pick<CategoryMutation, "name" | "parentId" | "sortOrder">> & Pick<CategoryMutation, "extraValue">) => Promise<unknown>;
  onDelete: (categoryId: number) => Promise<unknown>;
  onUpdate: (categoryId: number, input: CategoryMutation) => Promise<unknown>;
  subtitle?: string;
  title?: string;
}) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [createParentId, setCreateParentId] = useState<number | null | undefined>();
  const [draftName, setDraftName] = useState("");
  const [extraValue, setExtraValue] = useState(extraField?.defaultValue);
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<ManagedContentCategoryNode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const tree = useMemo(() => buildCategoryTree(categories), [categories]);

  const extraEditor = extraField && (
    <SelectField
      label={extraField.label}
      options={extraField.options}
      value={extraValue ?? extraField.defaultValue}
      onChange={setExtraValue}
      disabled={busy}
    />
  );

  const editorFields = { name: draftName, nameLabel, extraField: extraEditor, busy, onChange: setDraftName, onCancel: cancel };

  function startCreate(parentId: number | null) {
    setEditingId(null);
    setCreateParentId(parentId);
    setDraftName("");
    setExtraValue(extraField?.defaultValue);
  }

  function cancel() {
    setEditingId(null);
    setCreateParentId(undefined);
    setDraftName("");
  }

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      cancel();
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : errorMessage);
    } finally {
      setBusy(false);
    }
  }

  function saveCreate() {
    const name = draftName.trim();
    if (!name || createParentId === undefined) return;
    const siblings = categories.filter((item) => item.parentId === createParentId);
    const sortOrder = Math.max(0, ...siblings.map((item) => item.sortOrder)) + 10;
    void run(() => onCreate({ name, parentId: createParentId, sortOrder, extraValue }));
  }

  function drop(targetId: number, position: CategoryDropPosition) {
    if (draggedId === null) return;
    const updates = planCategoryDrop(categories, draggedId, targetId, position);
    setDraggedId(null);
    if (!updates.length) return;
    void run(async () => {
      for (const update of updates) {
        await onUpdate(update.id, { parentId: update.parentId, sortOrder: update.sortOrder });
      }
    });
  }

  return (
    <>
      <Modal
        className="content-category-modal"
        destroyOnHidden
        footer={<div className="content-category-modal-footer"><Button variant="secondary" icon="plus" disabled={busy} onClick={() => startCreate(null)}>{createLabel}</Button><Button variant="primary" disabled={busy} onClick={onClose}>{t("common.done")}</Button></div>}
        open title={<div className="content-category-modal-title"><strong>{title}</strong><span>{subtitle}</span></div>}
        width={560} onCancel={onClose}
      >
        <div className="content-category-list" aria-busy={busy}>
          {indicatorLabel && <div className="content-category-columns"><span>{indicatorLabel}</span></div>}
          {tree.map((category) => <CategoryManagementRow
            category={category} createParentId={createParentId} editorFields={editorFields}
            editingId={editingId} renderIndicator={renderIndicator} level={0}
            onCreateChild={startCreate}
            onDelete={setDeleting} onDragStart={setDraggedId} onDrop={drop}
            onSaveCreate={saveCreate}
            onSaveEdit={(item) => {
              const name = draftName.trim();
              if (!name || (name === item.name && extraValue === item.extraValue)) cancel();
              else void run(() => onUpdate(item.id, { name, extraValue }));
            }}
            onStartEdit={(item) => {
              setCreateParentId(undefined);
              setEditingId(item.id);
              setDraftName(item.name);
              setExtraValue(item.extraValue ?? extraField?.defaultValue);
            }}
            key={category.id}
          />)}
          {createParentId === null && (
            <CategoryManagementEditor className="content-category-create root" fields={editorFields} onSave={saveCreate} />
          )}
          {error && <div className="content-category-error">{error}</div>}
        </div>
      </Modal>
      <DecisionDialog
        open={Boolean(deleting)} onClose={() => setDeleting(null)} tone="danger" icon="trash"
        title={t("shared.delete_category")} description={deleteDescription}
        actions={<><Button variant="secondary" onClick={() => setDeleting(null)}>{t("common.cancel")}</Button><Button variant="danger-outline" disabled={busy} onClick={() => {
          if (!deleting) return;
          const id = deleting.id;
          setDeleting(null);
          void run(() => onDelete(id));
        }}>{t("common.delete")}</Button></>}
      />
    </>
  );
}
