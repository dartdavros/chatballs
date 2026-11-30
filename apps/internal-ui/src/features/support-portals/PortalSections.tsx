import { useMemo } from "react";

import { t } from "../../i18n";
import { Icon } from "../../shared/icons";
import type { PortalCategory } from "./model";
import { PortalVisibilityIcon } from "./PortalVisibilityIcon";
import { materialVisibility } from "./visibility";

type SectionRow = { category: PortalCategory; depth: number; count: number };

/** Разделы в порядке дерева с отступом по глубине (кадр PT3, левая панель). */
function sectionRows(categories: PortalCategory[]): SectionRow[] {
  const byParent = new Map<number | null, PortalCategory[]>();
  categories.forEach((category) => {
    const siblings = byParent.get(category.parentId) ?? [];
    siblings.push(category);
    byParent.set(category.parentId, siblings);
  });
  byParent.forEach((items) => items.sort((left, right) => (
    left.sortOrder - right.sortOrder || left.name.localeCompare(right.name, "ru")
  )));
  const rows: SectionRow[] = [];
  const walk = (parentId: number | null, depth: number) => {
    (byParent.get(parentId) ?? []).forEach((category) => {
      rows.push({ category, depth, count: category.articleCount });
      walk(category.id, depth + 1);
    });
  };
  walk(null, 0);
  return rows;
}

export function PortalSections({
  categories, canManage, selectedCategory, published, linkOnlySections, onSelect, onManage,
}: {
  categories: PortalCategory[];
  canManage: boolean;
  selectedCategory?: number;
  published: boolean;
  linkOnlySections: ReadonlySet<number>;
  onSelect: (id: number | undefined) => void;
  onManage: () => void;
}) {
  const rows = useMemo(() => sectionRows(categories), [categories]);
  const total = rows.filter(({ depth }) => depth === 0).reduce((sum, row) => sum + row.count, 0);
  return (
      <aside className="portal-sections">
        <header>
          <span>{t("portals.sections")}</span>
          {canManage && <button type="button" onClick={onManage}>{t("ai.manage")}</button>}
          <span className="portal-section-visibility-heading">{t("portals.visibility")}</span>
        </header>
        <nav>
          <button
            className={`portal-section-row${selectedCategory === undefined ? " is-active" : ""}`}
            style={{ paddingLeft: 9 }}
            type="button"
            onClick={() => { onSelect(undefined); }}
          >
            <Icon name="folder" size={15} strokeWidth={1.8} />
            <span>{t("portals.all_material")}</span>
            <small>{total}</small>
            <span className="portal-section-visibility" aria-hidden="true" />
          </button>
          {rows.map(({ category, depth, count }) => (
            <button
              className={`portal-section-row${selectedCategory === category.id ? " is-active" : ""}`}
              key={category.id}
              style={{ paddingLeft: 9 + depth * 16 }}
              type="button"
              onClick={() => { onSelect(category.id); }}
            >
              <span>{category.name}</span>
              <small>{count}</small>
              <span className="portal-section-visibility">
                <PortalVisibilityIcon visibility={materialVisibility(published, linkOnlySections.has(category.id))} />
              </span>
            </button>
          ))}
        </nav>
        {canManage && (
          <div className="portal-sections-foot">
            <button type="button" onClick={onManage}>
              <Icon name="plus" size={14} strokeWidth={2} />{t("portals.add_section")}</button>
          </div>
        )}
      </aside>
  );
}
