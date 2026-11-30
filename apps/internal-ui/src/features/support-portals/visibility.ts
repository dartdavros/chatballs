import { t } from "../../i18n";
import type { PortalCategory } from "./model";

export type PortalVisibility = "visible" | "link-only" | "hidden";

export function portalVisibilityOptions(): Array<[string, string]> {
  return [["false", t("portals.visible_in_portal")], ["true", t("portals.link_only")]];
}

export function materialVisibility(published: boolean, linkOnly: boolean): PortalVisibility {
  if (!published) return "hidden";
  return linkOnly ? "link-only" : "visible";
}

export function linkOnlySectionIds(categories: readonly PortalCategory[]): ReadonlySet<number> {
  const children = new Map<number, number[]>();
  const pending: number[] = [];
  for (const category of categories) {
    if (category.linkOnly) pending.push(category.id);
    if (category.parentId === null) continue;
    const siblings = children.get(category.parentId) ?? [];
    siblings.push(category.id);
    children.set(category.parentId, siblings);
  }

  const ids = new Set<number>();
  while (pending.length) {
    const id = pending.pop()!;
    if (ids.has(id)) continue;
    ids.add(id);
    for (const child of children.get(id) ?? []) pending.push(child);
  }
  return ids;
}
