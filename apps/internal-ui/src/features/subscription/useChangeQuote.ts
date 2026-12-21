import { useEffect, useState } from "react";
import { api, ApiError } from "../../api/client";
import { validPrice, type Invitation, type NextPayment, type Pricing } from "./pricing";

export type ChangeQuote = {
  pricing: Pricing;
  invitation: Invitation;
  next_payment: NextPayment | null;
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
  period_start: string | null;
  period_end: string;
};

export function useChangeQuote(organizationId: string, selection: URLSearchParams | undefined, first = false) {
  const query = selection?.toString();
  const url = query ? `/workspace/v1/cloud/organizations/${organizationId}/change/?${query}` : "";
  const [attempt, setAttempt] = useState(0);
  const [prior, setPrior] = useState<{url: string; pricing: Pricing}>();
  const [loaded, setLoaded] = useState<{url: string; attempt: number; quote?: ChangeQuote}>();

  useEffect(() => {
    setLoaded(undefined);
    if (!url) { setPrior(undefined); return; }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<ChangeQuote>(url, {signal: controller.signal})
        .then(quote => {
          if (controller.signal.aborted) return;
          const periodKnown = quote.outcome !== "upgrade" || first || (!!quote.period_start && !!quote.period_end);
          const valid = periodKnown && validPrice(quote.pricing) && quote.pricing.revision === quote.revision &&
            (!quote.next_payment || validPrice(quote.next_payment.pricing));
          setLoaded({ url, attempt, quote: valid ? quote : undefined });
        })
        .catch(() => {if (!controller.signal.aborted) setLoaded({url, attempt});});
    }, 150);
    return () => {clearTimeout(timer); controller.abort();};
  }, [url, attempt, first]);

  const result = loaded?.url === url && loaded.attempt === attempt ? loaded : undefined;
  const quote = result?.quote;
  function refresh(error: unknown) {
    if (error instanceof ApiError && error.status === 409 && error.payload.code === "quote_changed" && quote?.outcome === "upgrade") {
      setPrior({ url, pricing: quote.pricing });
    }
    setAttempt(value => value + 1);
  }
  return {
    quote, failed: !!result && !quote, refresh,
    comparison: prior && prior.url === url && quote && quote.revision !== prior.pricing.revision ? {
      before: prior.pricing.due_rub, after: quote.pricing.due_rub, accept: () => setPrior(undefined),
    } : undefined,
  };
}
