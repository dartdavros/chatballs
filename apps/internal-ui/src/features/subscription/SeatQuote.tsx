import { fmt, t } from "../../i18n";
import { ChangeAmounts } from "./ChangeAmounts";
import { money, seatsLabel, type Subscription } from "./model";
import type { ChangeQuote } from "./useChangeQuote";

export function SeatQuote({ subscription, quote, seats }: {
  subscription: Subscription;
  quote: ChangeQuote;
  seats: number;
}) {
  if (seats > subscription.seats) return <ChangeAmounts quote={quote} plan={subscription.plan_name} />;
  return <section className="seats-quote" aria-label={t("subscription.quote_label")} aria-live="polite">
    <div className="seats-price-line">
      <div>
        <h3>{t("subscription.quote_none_title")}</h3>
        <p>{t("subscription.quote_scheduled_text", { date: fmt.fullDate(subscription.period_end) })}</p>
      </div>
    </div>
    <dl className="billing-period">
      <div>
        <dt>{t("subscription.quote_next_payment")}</dt>
        <dd><strong>{t("subscription.per_month_amount", {
          amount: money(quote.next_payment?.pricing.due_rub ?? quote.monthly_price),
        })}</strong>
          <small>{t("subscription.quote_seats_price", {
            seats: seatsLabel(seats), price: money(quote.seat_price),
          })}</small></dd>
      </div>
      <div>
        <dt>{t("subscription.quote_renewal_date")}</dt>
        <dd><time dateTime={subscription.period_end}>{fmt.fullDate(subscription.period_end)}</time>
          <small>{t("subscription.quote_date_current", { seats: seatsLabel(subscription.seats) })}</small></dd>
      </div>
      {quote.incoming_basis === "seat" && <div>
        <dt>{t("subscription.quote_next_volume")}</dt>
        <dd>{fmt.number(quote.monthly_contacts)}<small>{t("subscription.quote_next_volume_note")}</small></dd>
      </div>}
    </dl>
  </section>;
}
