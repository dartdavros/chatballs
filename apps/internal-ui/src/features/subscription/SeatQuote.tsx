import { fmt, t } from "../../i18n";
import { money, seatsLabel, type Subscription } from "./model";
import type { ChangeQuote } from "./useChangeQuote";

// «Стоимость и дата изменения» кадра 22: доплата за оставшуюся часть периода,
// стоимость полного месяца, дата продления и объём обращений.
export function SeatQuote({ subscription, quote, seats }: {
  subscription: Subscription;
  quote: ChangeQuote;
  seats: number;
}) {
  const increase = seats > subscription.seats;
  return <section className="seats-quote" aria-label={t("subscription.quote_label")} aria-live="polite">
    <div className="seats-price-line">
      <div>
        <h3>{increase ? t("subscription.quote_due_title") : t("subscription.quote_none_title")}</h3>
        <p>{increase
          ? t("subscription.quote_due_text", { seats: seatsLabel(seats - subscription.seats) })
          : t("subscription.quote_scheduled_text", { date: fmt.fullDate(subscription.period_end) })}</p>
      </div>
      {increase && <strong className="seats-due">{money(quote.due_now)}</strong>}
    </div>
    <dl className="billing-period">
      <div>
        <dt>{increase ? t("subscription.quote_full_month") : t("subscription.quote_next_payment")}</dt>
        <dd><strong>{t("subscription.per_month_amount", { amount: money(quote.monthly_price) })}</strong>
          <small>{t("subscription.quote_seats_price", {
            seats: seatsLabel(seats), price: money(quote.seat_price),
          })}</small></dd>
      </div>
      <div>
        <dt>{t("subscription.quote_renewal_date")}</dt>
        <dd><time dateTime={subscription.period_end}>{fmt.fullDate(subscription.period_end)}</time>
          <small>{increase ? t("subscription.quote_date_kept")
            : t("subscription.quote_date_current", { seats: seatsLabel(subscription.seats) })}</small></dd>
      </div>
      {quote.incoming_basis === "seat" && (increase
        ? <div>
          <dt>{t("subscription.quote_period_volume")}</dt>
          <dd>{t("subscription.quote_period_volume_text", { count: fmt.number(quote.period_contacts) })}
            <small>{t("subscription.quote_period_volume_note", { count: fmt.number(quote.monthly_contacts) })}</small></dd>
        </div>
        : <div>
          <dt>{t("subscription.quote_next_volume")}</dt>
          <dd>{fmt.number(quote.monthly_contacts)}<small>{t("subscription.quote_next_volume_note")}</small></dd>
        </div>)}
    </dl>
  </section>;
}
