import { useLayoutEffect, useRef, type RefObject } from "react";

import type { PortalArticle } from "./model";

export function useArticleRowMotion(
  table: RefObject<HTMLTableElement | null>,
  articles: readonly PortalArticle[],
  sourceId?: number,
  targetId?: number,
  placement?: "before" | "after",
) {
  const positions = useRef(new Map<HTMLTableRowElement, number>());

  useLayoutEffect(() => {
    const root = table.current;
    if (!root) return;
    const rows = root.querySelectorAll<HTMLTableRowElement>("[data-portal-order-row]:not([data-drag-source])");
    const next = new Map(Array.from(rows, (row) => [row, row.offsetTop]));
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (const [row, top] of next) {
        const previous = positions.current.get(row);
        if (previous === undefined || previous === top) continue;
        const transform = window.getComputedStyle(row).transform;
        const offset = transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m42;
        for (const animation of row.getAnimations()) {
          if (animation.id === "portal-row-position") animation.cancel();
        }
        const delta = previous - top + offset;
        const animation = row.animate(
          [{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }],
          { duration: 160, easing: "ease-out" },
        );
        animation.id = "portal-row-position";
      }
    }
    positions.current = next;
  }, [table, articles, sourceId, targetId, placement]);
}
