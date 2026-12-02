import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import { t } from "../../i18n";
import { useRealtime, useRealtimeEvent } from "../realtime/RealtimeProvider";
import { waitingCalls, type WaitingCall } from "./api";

export function useWaitingCalls(onTake: (call: WaitingCall) => Promise<void>) {
  const [items, setItems] = useState<WaitingCall[] | null>(null);
  const [ring, setRing] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const known = useRef(new Set<string>());
  const loading = useRef(false);
  const pending = useRef(false);
  const taking = useRef(false);
  const version = useRef(0);
  const { connected } = useRealtime();
  const refresh = useCallback(async () => {
    if (loading.current || taking.current) {
      pending.current = true;
      return;
    }
    pending.current = false;
    const sequence = ++version.current;
    loading.current = true;
    try {
      const next = await waitingCalls();
      if (sequence !== version.current) return;
      if (next.some(item => !known.current.has(item.id))) setRing(n => n + 1);
      known.current = new Set(next.map(item => item.id));
      setItems(next);
      setLoadError("");
    } catch {
      if (sequence === version.current) setLoadError(t("common.request_failed"));
    } finally {
      if (sequence === version.current) {
        loading.current = false;
        if (pending.current) void refresh();
      }
    }
  }, []);

  useRealtimeEvent("notifications.changed", refresh);
  useRealtimeEvent("calls.queue.changed", refresh);
  useRealtimeEvent("work_status.changed", refresh);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(refresh, connected ? 10000 : 2500);
    window.addEventListener("focus", refresh);
    return () => {
      version.current++;
      loading.current = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh, connected]);

  async function take(call: WaitingCall) {
    if (taking.current) return;
    version.current++;
    loading.current = false;
    taking.current = true;
    setBusy(true);
    setActionError("");
    try {
      await onTake(call);
      setItems(rows => rows?.filter(item => item.id !== call.id) ?? null);
    } catch (error) {
      // A competing claim removes the row. Other conflicts may leave it actionable.
      if (error instanceof ApiError && [404, 409].includes(error.status)) {
        try {
          const remaining = await waitingCalls();
          setItems(remaining);
          if (remaining.some(item => item.id === call.id)) setActionError(error.message);
        } catch { setActionError(error.message); }
      } else setActionError(error instanceof Error ? error.message : t("common.request_failed"));
    } finally {
      taking.current = false;
      setBusy(false);
      void refresh();
    }
  }
  return { items, ring, busy, take, loadError, actionError };
}
