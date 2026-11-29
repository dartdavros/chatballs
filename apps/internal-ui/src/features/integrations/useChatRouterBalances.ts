import { useEffect, useState } from "react";
import { api } from "../../api/client";
import type { Integration } from "./model";

const REFRESH_INTERVAL_MS = 30_000;
type Balance = NonNullable<Integration["balance"]> | null;
type BalanceSnapshot = { items: Integration[]; balances: Partial<Record<number, Balance>> };

export function useChatRouterBalances(items: Integration[], enabled: boolean): Integration[] {
  const [snapshot, setSnapshot] = useState<BalanceSnapshot>();

  useEffect(() => {
    if (!enabled) return;
    const connections = items.filter(item => item.provider === "CHATROUTER");
    if (connections.length === 0) return;

    const controller = new AbortController();
    const inFlight = new Set<number>();

    async function refreshBalance(id: number) {
      if (inFlight.has(id)) return;
      inFlight.add(id);
      const { balance } = await api<{ balance: Balance }>(`/api/v1/integrations/${id}/balance/`, {
        signal: controller.signal,
      }).catch(() => ({ balance: null }));
      inFlight.delete(id);
      if (controller.signal.aborted) return;
      setSnapshot(previous => ({
        items,
        balances: { ...(previous?.items === items ? previous.balances : {}), [id]: balance },
      }));
    }

    function refreshVisibleBalances() {
      if (document.visibilityState !== "visible") return;
      for (const { id } of connections) void refreshBalance(id);
    }

    refreshVisibleBalances();
    const timer = window.setInterval(refreshVisibleBalances, REFRESH_INTERVAL_MS);
    document.addEventListener("visibilitychange", refreshVisibleBalances);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshVisibleBalances);
    };
  }, [enabled, items]);

  if (!enabled) return items;
  const balances = snapshot?.items === items ? snapshot.balances : {};
  return items.map(item => item.provider === "CHATROUTER" ? { ...item, balance: balances[item.id] ?? null } : item);
}
