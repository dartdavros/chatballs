import { useLayoutEffect, useRef, type PointerEvent } from "react";

// Every expansion starts alongside the list. Dragging affects only this opening.
export function useQueuePanelPosition(dock: HTMLElement, onClose: () => void) {
  const ref = useRef<HTMLElement>(null);
  const offset = useRef({ x: 0, y: 0 });
  const start = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);
  function place() {
    const panel = ref.current;
    if (!panel) return;
    const x = dock.getBoundingClientRect().left - 24 + offset.current.x;
    const y = (window.innerHeight - panel.offsetHeight) / 2 + offset.current.y;
    panel.style.left = Math.max(8, Math.min(window.innerWidth - panel.offsetWidth - 8, x)) + "px";
    panel.style.top = Math.max(8, Math.min(window.innerHeight - panel.offsetHeight - 8, y)) + "px";
  }
  useLayoutEffect(() => {
    const update = () => { if (dock.offsetWidth) place(); else onClose(); };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(dock);
    if (ref.current) observer.observe(ref.current);
    window.addEventListener("resize", update);
    return () => { observer.disconnect(); window.removeEventListener("resize", update); };
  }, [dock, onClose]);
  const drag = {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.button || (e.target as Element).closest("button")) return;
      start.current = { x: e.clientX, y: e.clientY, dx: offset.current.x, dy: offset.current.y };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      if (!start.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      offset.current = { x: start.current.dx + e.clientX - start.current.x, y: start.current.dy + e.clientY - start.current.y };
      place();
    },
    onLostPointerCapture() { start.current = null; },
  };
  return { ref, drag };
}
