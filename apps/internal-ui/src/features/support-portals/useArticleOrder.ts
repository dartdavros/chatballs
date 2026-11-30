import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { t } from "../../i18n";
import { movePortalArticle, portalErrorMessage, type PortalArticle } from "./model";

type Destination = { id: number; placement: "before" | "after" };
type Pointer = { id: number; originX: number; originY: number; left: number; top: number; x: number; y: number; width: number; height: number };
type RowLayout = { height: number; columns: number[] };
type Drag = { source: PortalArticle; target: Destination | null; pointer: Pointer | null; layout: RowLayout };

function measureRow(row: HTMLTableRowElement): RowLayout {
  return {
    height: row.getBoundingClientRect().height,
    columns: Array.from(row.cells, (cell) => cell.getBoundingClientRect().width),
  };
}

export function useArticleOrder(portalId: number, items: PortalArticle[], reload: () => Promise<unknown>) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const current = useRef<Drag | null>(null);
  const [dropped, setDropped] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");

  function update(next: Drag | null) {
    current.current = next;
    setDrag(next);
  }

  function eligible(article: PortalArticle) {
    return items.filter((item) => item.category.id === article.category.id && item.status !== "ARCHIVED");
  }

  async function finish() {
    const move = current.current;
    current.current = null;
    if (!move?.target) {
      setDrag(null);
      return;
    }
    setDrag({ ...move, pointer: null });
    setError("");
    setBusy(true);
    try {
      await movePortalArticle(portalId, move.source.id, move.target.id, move.target.placement);
      await reload();
      setDropped(move.source.id);
    } catch (caught) {
      setError(portalErrorMessage(caught, t("portals.reorder_failed")));
    } finally {
      setDrag(null);
      setBusy(false);
    }
  }

  function cancel() {
    if (!current.current) return;
    update(null);
    setAnnouncement("");
  }

  function keydown(article: PortalArticle, event: KeyboardEvent<HTMLButtonElement>) {
    if (busy || ![" ", "Enter", "ArrowUp", "ArrowDown", "Escape"].includes(event.key)) return;
    const move = current.current;
    if (move && (move.pointer || move.source.id !== article.id)) return;
    if (!move && event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") {
      cancel();
      return;
    }
    const siblings = eligible(article);
    const origin = siblings.findIndex((item) => item.id === article.id);
    if (!move) {
      const row = event.currentTarget.closest("tr");
      if (!row || siblings.length < 2) return;
      update({ source: article, target: null, pointer: null, layout: measureRow(row) });
      setAnnouncement(t("portals.reorder_position", { position: origin + 1, total: siblings.length }));
    } else if (event.key === " " || event.key === "Enter") {
      void finish();
    } else {
      const index = move.target ? siblings.findIndex((item) => item.id === move.target?.id) : origin;
      const next = Math.max(0, Math.min(siblings.length - 1, index + (event.key === "ArrowUp" ? -1 : 1)));
      const target = next === origin ? null : { id: siblings[next].id, placement: next < origin ? "before" : "after" } as const;
      update({ ...move, target });
      setAnnouncement(t("portals.reorder_position", { position: next + 1, total: siblings.length }));
      event.currentTarget.closest("table")?.querySelector(`[data-portal-order-row="${siblings[next].id}"]`)
        ?.scrollIntoView({ block: "nearest" });
    }
  }

  function pointerDown(article: PortalArticle, event: PointerEvent<HTMLButtonElement>) {
    if (busy || event.button !== 0 || current.current || eligible(article).length < 2) return;
    const row = event.currentTarget.closest("tr");
    const table = event.currentTarget.closest("table");
    if (!row || !table) return;
    const bounds = row.getBoundingClientRect();
    table.setPointerCapture(event.pointerId);
    update({ source: article, target: null, layout: measureRow(row), pointer: {
      id: event.pointerId, originX: event.clientX, originY: event.clientY,
      left: bounds.left, top: bounds.top, x: bounds.left, y: bounds.top, width: bounds.width, height: bounds.height,
    } });
  }

  function pointerMove(event: PointerEvent<HTMLTableElement>) {
    const move = current.current;
    const pointer = move?.pointer;
    if (!move || !pointer || pointer.id !== event.pointerId) return;
    if (!dragging.current && Math.hypot(event.clientX - pointer.originX, event.clientY - pointer.originY) < 5) return;
    dragging.current = true;
    const table = event.currentTarget;
    const hovered = document.elementFromPoint(event.clientX, event.clientY);
    const inTable = hovered?.closest("table") === table;
    const slot = table?.querySelector("[data-portal-order-slot]")?.getBoundingClientRect();
    const overSlot = slot && event.clientX >= slot.left && event.clientX <= slot.right
      && event.clientY >= slot.top && event.clientY <= slot.bottom;
    const row = inTable ? hovered?.closest<HTMLElement>("[data-portal-order-row]") : null;
    const targetArticle = eligible(move.source).find((item) => item.id === Number(row?.dataset.portalOrderRow));
    const rect = row?.getBoundingClientRect();
    let target = overSlot ? move.target : null;
    if (!overSlot && targetArticle && rect && targetArticle.id !== move.source.id) {
      target = { id: targetArticle.id, placement: event.clientY < rect.top + rect.height / 2 ? "before" : "after" };
    }
    update({ ...move, target, pointer: {
      ...pointer,
      x: pointer.left + event.clientX - pointer.originX,
      y: pointer.top + event.clientY - pointer.originY,
    } });
  }

  const dragging = useRef(false);
  function pointerEnd(event: PointerEvent<HTMLTableElement>, commit: boolean) {
    if (current.current?.pointer?.id !== event.pointerId) return;
    dragging.current = false;
    if (commit) void finish();
    else cancel();
  }

  return {
    busy, error, announcement, drag, dropped, clearDropped: () => setDropped(null), dragging: dragging.current,
    keydown, pointerDown, pointerMove, pointerEnd, cancel,
  };
}
