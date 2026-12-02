import { useEffect, useRef, type RefObject } from "react";
import { poll, SessionExpired, type Poll } from "./api";

export function useChatPolling(token: string | null, lastId: RefObject<number>, ready: RefObject<boolean>, ingest: (data: Poll, notify: boolean) => void, forget: () => void) {
  const callbacks = useRef({ ingest, forget });
  callbacks.current = { ingest, forget };
  useEffect(() => {
    if (!token) return;
    let alive = true;
    let checking = false;
    const tick = async () => {
      if (checking) return;
      checking = true;
      try {
        const data = await poll(token, lastId.current);
        if (alive) {
          callbacks.current.ingest(data, ready.current);
          ready.current = true;
        }
      } catch (error) {
        if (alive && error instanceof SessionExpired) callbacks.current.forget();
        // Сеть или лимит: продолжаем опрашивать.
      } finally { checking = false; }
    };
    void tick();
    const timer = setInterval(tick, 2500);
    return () => { alive = false; clearInterval(timer); };
  }, [token]);
}
