import { useEffect, useState } from "react";
import { api } from "../../api/client";

export type ChangeQuote = {
  revision: string;
  plan: string;
  seats: number;
  outcome: "upgrade" | "scheduled";
  seat_price: number;
  monthly_price: number;
  due_now: number;
  monthly_contacts: number;
  period_contacts: number;
  incoming_basis: "seat" | "organization";
  history_months: number;
  history_from: string;
  period_end: string;
};

export function useChangeQuote(organizationId: string, selection: URLSearchParams | undefined) {
  const query = selection?.toString();
  const url = query ? `/workspace/v1/cloud/organizations/${organizationId}/change/?${query}` : "";
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{url: string; attempt: number; quote?: ChangeQuote}>();

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<ChangeQuote>(url, {signal: controller.signal})
        .then(quote => {if (!controller.signal.aborted) setLoaded({url, attempt, quote});})
        .catch(() => {if (!controller.signal.aborted) setLoaded({url, attempt});});
    }, 150);
    return () => {clearTimeout(timer); controller.abort();};
  }, [url, attempt]);

  const result = loaded?.url === url && loaded.attempt === attempt ? loaded : undefined;
  return {quote: result?.quote, failed: !!result && !result.quote, refresh: () => setAttempt(value => value + 1)};
}
