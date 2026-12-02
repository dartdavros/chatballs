import { useCallback, useEffect, useRef } from "react";
import type { CallSide } from "@chatballs/shared";

export function useCallTab(side: CallSide) {
  const held = useRef<{ key: string; release: () => void } | null>(null);
  const marker = `chatballs-call:${side}`;
  const forget = useCallback(() => {
    const owner = held.current;
    if (!owner) return;
    owner.release();
    held.current = null;
    try {
      if (sessionStorage.getItem(marker) === owner.key) sessionStorage.removeItem(marker);
    } catch { /* Storage is optional for explicit calls. */ }
  }, [marker]);
  useEffect(() => () => {
    held.current?.release();
    held.current = null;
  }, []);
  const owns = useCallback((id: string) => {
    try { return sessionStorage.getItem(marker) === id; } catch { return false; }
  }, [marker]);
  const acquire = useCallback(async (id: string, restore = false) => {
    if (held.current?.key === id) return true;
    if (restore && (!owns(id) || !navigator.locks)) return false;
    forget();
    let release = () => {};
    if (navigator.locks) {
      const obtained = await new Promise<boolean>((resolve, reject) => {
        void navigator.locks.request(`${marker}:${id}`, { ifAvailable: true }, lock => {
          if (!lock) { resolve(false); return; }
          return new Promise<void>(done => { release = done; resolve(true); });
        }).catch(reject);
      });
      if (!obtained) return false;
    }
    held.current = { key: id, release };
    try { sessionStorage.setItem(marker, id); } catch { /* Explicit call still works. */ }
    return true;
  }, [forget, marker, owns]);
  return { owns, acquire, forget };
}
