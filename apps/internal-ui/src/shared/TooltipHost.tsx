import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./tooltip.css";

function tipAnchor(target: EventTarget | null): Element | null {
  return target instanceof Element ? target.closest('[data-tip]:not([data-tip=""])') : null;
}

export function TooltipHost() {
  const id = useId();
  const latest = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<Element | null>(null);

  useEffect(() => {
    const hide = () => setAnchor(null);
    const pointerOver = (event: PointerEvent) => {
      if (event.buttons || event.pointerType === "touch") return;
      setAnchor(tipAnchor(event.target));
    };
    const focusIn = (event: FocusEvent) => {
      const focused = event.target;
      setAnchor(focused instanceof Element && focused.matches(":focus-visible") ? tipAnchor(focused) : null);
    };
    const leave = (event: PointerEvent | FocusEvent) => {
      if (tipAnchor(event.target) !== tipAnchor(event.relatedTarget)) hide();
    };
    const keyDown = (event: KeyboardEvent) => { if (event.key === "Escape") hide(); };

    document.addEventListener("pointerover", pointerOver);
    document.addEventListener("pointerout", leave);
    document.addEventListener("focusin", focusIn);
    document.addEventListener("focusout", leave);
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("keydown", keyDown);
    document.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("pointerover", pointerOver);
      document.removeEventListener("pointerout", leave);
      document.removeEventListener("focusin", focusIn);
      document.removeEventListener("focusout", leave);
      document.removeEventListener("pointerdown", hide, true);
      document.removeEventListener("keydown", keyDown);
      document.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, []);

  const text = anchor?.getAttribute("data-tip");
  useLayoutEffect(() => {
    const tip = latest.current;
    if (!anchor || !tip || !text) return;

    const target = anchor.getBoundingClientRect();
    const { width, height } = tip.getBoundingClientRect();
    const clamp = (value: number, end: number) => Math.max(8, Math.min(end - 8, value));
    const toRight = anchor.getAttribute("data-tip-side") === "right" && target.right + 10 + width + 8 <= window.innerWidth;
    const left = toRight ? target.right + 10 : target.left + (target.width - width) / 2;
    const top = toRight ? target.top + (target.height - height) / 2
      : target.top >= height + 16 ? target.top - height - 8 : target.bottom + 8;
    tip.style.left = `${clamp(left, window.innerWidth - width)}px`;
    tip.style.top = `${clamp(top, window.innerHeight - height)}px`;

    const previous = anchor.getAttribute("aria-describedby");
    anchor.setAttribute("aria-describedby", [previous, id].filter(Boolean).join(" "));
    return () => {
      const current = anchor.getAttribute("aria-describedby")?.split(/\s+/).filter(value => value !== id).join(" ");
      if (current) anchor.setAttribute("aria-describedby", current);
      else anchor.removeAttribute("aria-describedby");
    };
  }, [anchor, id, text]);

  if (!anchor?.isConnected || !text) return null;
  return createPortal(<div ref={latest} id={id} role="tooltip" className="app-tooltip">{text}</div>, document.body);
}
