import { useEffect, useRef, useState } from "react";

export type RefundStep = "payment" | "refund" | "refund-status";
type Selection = { step: RefundStep; id: number | null; request?: string };
const owned = "chatballsRefundDialog";

export function readSelection(search: string): Selection | null {
  const params = new URLSearchParams(search);
  const [step, extra] = params.getAll("dialog");
  if (extra !== undefined || (step !== "payment" && step !== "refund" && step !== "refund-status")) return null;
  const ids = params.getAll("payment");
  const id = ids.length === 1 && /^[1-9]\d*$/.test(ids[0]) ? Number(ids[0]) : NaN;
  const keys = params.getAll("request");
  if (keys.length && (keys.length !== 1 || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(keys[0]))) return { step, id: null };
  return { step, id: Number.isSafeInteger(id) ? id : null, ...(keys.length ? {request: keys[0].toLowerCase()} : {}) };
}

export function useRefundNavigation() {
  const read = () => readSelection(window.location.search);
  const [selection, setSelection] = useState(read);
  const trigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const sync = () => setSelection(readSelection(window.location.search));
    window.addEventListener("popstate", sync);
    window.addEventListener("pageshow", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("pageshow", sync);
    };
  }, []);

  function navigate(step: RefundStep, id: number, request?: string) {
    const current = read();
    if (current?.step === step && current.id === id && current.request === request) return;
    const url = new URL(window.location.href);
    url.searchParams.set("dialog", step);
    url.searchParams.set("payment", String(id));
    if (request) url.searchParams.set("request", request); else url.searchParams.delete("request");
    if (current) history.replaceState(history.state, "", url);
    else {
      trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      history.pushState({ ...history.state, [owned]: true }, "", url);
    }
    setSelection({ step, id, request });
  }

  function close() {
    if (!read()) return;
    if (history.state?.[owned]) { history.back(); return; }
    const url = new URL(window.location.href);
    url.searchParams.delete("dialog");
    url.searchParams.delete("payment");
    url.searchParams.delete("request");
    history.replaceState(history.state, "", url);
    setSelection(null);
  }

  function restoreFocus() {
    const target = trigger.current;
    trigger.current = null;
    (target?.isConnected ? target : document.querySelector<HTMLElement>("#subscription-heading"))?.focus();
  }
  return { selection, navigate, close, restoreFocus };
}
