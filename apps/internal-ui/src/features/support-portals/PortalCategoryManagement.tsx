import { CategoryManagementDialog } from "../../shared/content-library/CategoryManagementDialog";
import {
  createPortalCategory,
  deletePortalCategory,
  updatePortalCategory,
  type PortalCategory,
} from "./model";
import { PortalVisibilityIcon } from "./PortalVisibilityIcon";
import { materialVisibility, portalVisibilityOptions } from "./visibility";
import { t } from "../../i18n";

export function PortalCategoryManagement({
  categories,
  onChanged,
  onClose,
  portalId,
  published,
  linkOnlySections,
}: {
  categories: PortalCategory[];
  onChanged: () => Promise<void>;
  onClose: () => void;
  portalId: number;
  published: boolean;
  linkOnlySections: ReadonlySet<number>;
}) {
  return (
    <CategoryManagementDialog
      categories={categories.map((item) => ({
        id: item.id,
        name: item.name,
        parentId: item.parentId,
        sortOrder: item.sortOrder,
        count: item.articleCount,
        isSystem: item.isSystem,
        extraValue: String(item.linkOnly),
      }))}
      nameLabel={t("portals.section_name")}
      indicatorLabel={t("portals.visibility")}
      renderIndicator={({ id }) => <PortalVisibilityIcon visibility={materialVisibility(published, linkOnlySections.has(id))} />}
      extraField={{ label: t("portals.visibility"), options: portalVisibilityOptions(), defaultValue: "false" }}
      createLabel={t("portals.create_section")}
      deleteDescription={t("portals.section_can_only_deleted_once")}
      errorMessage={t("portals.could_not_change_sections")}
      subtitle={t("portals.section_decides_where_articles_sit")}
      title={t("portals.manage_sections")}
      onChanged={onChanged}
      onClose={onClose}
      onCreate={({ extraValue, ...input }) => createPortalCategory(portalId, { ...input, linkOnly: extraValue === "true" })}
      onDelete={(categoryId) => deletePortalCategory(portalId, categoryId)}
      onUpdate={(categoryId, { extraValue, ...input }) => updatePortalCategory(portalId, categoryId, {
        ...input,
        linkOnly: extraValue === undefined ? undefined : extraValue === "true",
      })}
    />
  );
}
