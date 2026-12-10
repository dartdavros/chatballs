import { fmt, t } from "../../i18n";
import { money, seatsLabel, type Subscription } from "./model";
import { incomingFor, monthlyPrice, type CloudPlan } from "./management";
import { dueNow, periodicContacts, remainingShare } from "./quote";

// «Стоимость и дата изменения» кадра 22: доплата за оставшуюся часть периода,
// стоимость полного месяца, дата продления и объём обращений.
export function SeatQuote({ subscription, plan, seats }: {
  subscription: Subscription;
  plan: CloudPlan;
  seats: number;
}) {
  const increase = seats > subscription.seats;
  const share = remainingShare(subscription.period_start, subscription.period_end, new Date());
  const currentMonthly = monthlyPrice(plan, subscription.seats);
  const targetMonthly = monthlyPrice(plan, seats);
  const monthlyContacts = incomingFor(plan, seats);
  const periodContacts = periodicContacts(incomingFor(plan, subscription.seats), monthlyContacts, share, subscription.incoming_volume ?? undefined);
  return <section className="seats-quote" aria-label={t("subscription.quote_label")} aria-live="polite">
    <div className="seats-price-line">
      <div>
        <h3>{increase ? t("subscription.quote_due_title") : t("subscription.quote_none_title")}</h3>
        <p>{increase
          ? t("subscription.quote_due_text", { seats: seatsLabel(seats - subscription.seats) })
          : t("subscription.quote_scheduled_text", { date: fmt.fullDate(subscription.period_end) })}</p>
      </div>
      {increase && <strong className="seats-due">{money(dueNow(currentMonthly, targetMonthly, share))}</strong>}
    </div>
    <dl className="billing-period">
      <div>
        <dt>{increase ? t("subscription.quote_full_month") : t("subscription.quote_next_payment")}</dt>
        <dd><strong>{t("subscription.per_month_amount", { amount: money(targetMonthly) })}</strong>
          <small>{t("subscription.quote_seats_price", {
            seats: seatsLabel(seats), price: money(plan.seat_price),
          })}</small></dd>
      </div>
      <div>
        <dt>{t("subscription.quote_renewal_date")}</dt>
        <dd><time dateTime={subscription.period_end}>{fmt.fullDate(subscription.period_end)}</time>
          <small>{increase ? t("subscription.quote_date_kept")
            : t("subscription.quote_date_current", { seats: seatsLabel(subscription.seats) })}</small></dd>
      </div>
      {plan.incoming_basis === "seat" && (increase
        ? <div>
          <dt>{t("subscription.quote_period_volume")}</dt>
          <dd>{t("subscription.quote_period_volume_text", { count: fmt.number(periodContacts) })}
            <small>{t("subscription.quote_period_volume_note", { count: fmt.number(monthlyContacts) })}</small></dd>
        </div>
        : <div>
          <dt>{t("subscription.quote_next_volume")}</dt>
          <dd>{fmt.number(monthlyContacts)}<small>{t("subscription.quote_next_volume_note")}</small></dd>
        </div>)}
    </dl>
  </section>;
}
