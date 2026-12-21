import { t } from "../../i18n";
import { money, seatsLabel } from "./model";
import { OrderAmounts } from "./OrderAmounts";
import { shortBillingDate } from "./pricing";
import type { ChangeQuote } from "./useChangeQuote";

type Amounts = Pick<ChangeQuote, "period_start" | "period_end" | "next_payment" | "pricing" | "seats">;

export function ChangeAmounts({ quote, plan, first = false }: { quote: Amounts; plan: string; first?: boolean }) {
  const start = !first && quote.period_start ? shortBillingDate(quote.period_start) : null;
  const next = quote.next_payment;
  return <section className="seats-quote" aria-live="polite">
    <strong>{first ? t("subscription.quote_month") : start && t("subscription.quote_period", {
      start, end: shortBillingDate(quote.period_end, true),
    })}</strong>
    <OrderAmounts pricing={quote.pricing} label={t(first ? "subscription.order_total" : "subscription.order_remaining")} />
    {first && <p className="order-hint">{t("subscription.period_after_payment")}</p>}
    {start && next?.at && <p className="order-hint">{t("subscription.quote_summary", {
      start, plan, seats: seatsLabel(quote.seats), date: shortBillingDate(next.at), amount: money(next.pricing.due_rub),
    })}</p>}
  </section>;
}
