import type { DragEvent, ReactNode } from "react";

import { Icon } from "../icons";
import { CategoryManagementEditor, type CategoryEditorFields } from "./CategoryManagementEditor";
import type {
  CategoryDropPosition,
  ManagedContentCategoryNode,
} from "./categoryManagementModel";
import { t } from "../../i18n";

function dropPosition(event: DragEvent<HTMLDivElement>, isSystem: boolean): CategoryDropPosition {
  const bounds = event.currentTarget.getBoundingClientRect();
  const offset = (event.clientY - bounds.top) / bounds.height;
  if (offset < 0.3) return "before";
  if (offset > 0.7 || isSystem) return "after";
  return "inside";
}

export function CategoryManagementRow({
  category,
  createParentId,
  editorFields,
  editingId,
  renderIndicator,
  level,
  onCreateChild,
  onDelete,
  onDragStart,
  onDrop,
  onSaveCreate,
  onSaveEdit,
  onStartEdit,
}: {
  category: ManagedContentCategoryNode;
  createParentId: number | null | undefined;
  editorFields: CategoryEditorFields;
  editingId: number | null;
  renderIndicator?: (category: ManagedContentCategoryNode) => ReactNode;
  level: number;
  onCreateChild: (categoryId: number) => void;
  onDelete: (category: ManagedContentCategoryNode) => void;
  onDragStart: (categoryId: number) => void;
  onDrop: (targetId: number, position: CategoryDropPosition) => void;
  onSaveCreate: () => void;
  onSaveEdit: (category: ManagedContentCategoryNode) => void;
  onStartEdit: (category: ManagedContentCategoryNode) => void;
}) {
  const locked = Boolean(category.isSystem);
  const deletable = !locked && category.children.length === 0 && category.count === 0;
  return (
    <>
      <div
        className={editingId === category.id ? "content-category-row is-editing" : "content-category-row"}
        draggable={!locked && editingId !== category.id}
        style={{ paddingLeft: 10 + level * 20 }}
        onDragOver={(event) => event.preventDefault()}
        onDragStart={() => onDragStart(category.id)}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onDrop(category.id, dropPosition(event, locked));
        }}
      >
        {locked ? <span className="content-category-grip-spacer" /> : <span className="content-category-grip"><Icon name="grip" size={14} /></span>}
        <Icon name={category.children.length ? "chevron" : "folder"} size={14} />
        {editingId === category.id ? (
          <CategoryManagementEditor fields={editorFields} onSave={() => onSaveEdit(category)} />
        ) : <>
          <button className="content-category-name" disabled={locked} type="button" onClick={() => onStartEdit(category)}>{category.name}</button>
          {locked && <span className="content-system-badge">{t("shared.sys")}</span>}
          {renderIndicator && <span className="content-category-indicator">{renderIndicator(category)}</span>}
          <span className="content-category-count">{category.count}</span>
          {!locked && <button aria-label={t("shared.create_subcategory_in", { name: category.name })} className="content-category-action" type="button" onClick={() => onCreateChild(category.id)}><Icon name="plus" size={14} /></button>}
          {locked && renderIndicator && <span className="content-category-action-spacer" />}
          <button aria-label={t("shared.delete_named", { name: category.name })} className="content-category-delete" disabled={!deletable} type="button" onClick={() => onDelete(category)}><Icon name="trash" size={14} /></button>
        </>}
      </div>
      {createParentId === category.id && (
        <CategoryManagementEditor className="content-category-create" fields={editorFields}
          style={{ marginLeft: 50 + level * 20 }} onSave={onSaveCreate} />
      )}
      {category.children.map((child) => <CategoryManagementRow
        category={child} createParentId={createParentId} editorFields={editorFields}
        editingId={editingId} renderIndicator={renderIndicator} level={level + 1}
        onCreateChild={onCreateChild} onDelete={onDelete} onDragStart={onDragStart}
        onDrop={onDrop} onSaveCreate={onSaveCreate}
        onSaveEdit={onSaveEdit} onStartEdit={onStartEdit} key={child.id}
      />)}
    </>
  );
}
