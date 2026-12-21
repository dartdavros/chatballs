import { fmt, t } from "../../i18n";
import { StatusPill } from "../../shared/ui";
import { chargeDate, currentPrice, money, nextTerms, seatsLabel, type Subscription } from "./model";
import { billingPeriodLabel, shortBillingDate } from "./pricing";
import { SeatSummary } from "./SeatSummary";

export function SubscriptionTerms({ subscription }: { subscription: Subscription }) {
  const pilot = subscription.plan === "pilot";
  const next = nextTerms(subscription);
  const charge = chargeDate(subscription);
  const period = billingPeriodLabel(subscription.period_start, subscription.period_end, pilot && !subscription.payments.length);
  const date = charge ?? subscription.next_payment?.at ?? subscription.period_end;
  return <article className="administration-card subscription-terms" aria-labelledby="subscription-plan-heading">
    <div className="subscription-card-heading">
      <h2 id="subscription-plan-heading">{t("subscription.plan_heading", { plan: subscription.plan_name })}</h2>
      <StatusPill status={subscription.terms_applied && !subscription.grace_until ? "healthy" : "pending"}
        label={subscription.grace_until ? t("subscription.grace", {date: fmt.fullDate(subscription.grace_until)})
          : t(subscription.terms_applied ? "subscription.status_active" : "subscription.applying")} />
    </div>
    <div className="subscription-price">
      <strong>{money(currentPrice(subscription))}</strong>
      <span>{t("subscription.per_month", { seats: seatsLabel(subscription.seats) })}</span>
    </div>
    {!pilot && !!subscription.discount_month && <p className="subscription-discount">
      {t("subscription.discount_month", { month: subscription.discount_month })}
    </p>}
    <dl className="billing-period">
      {period && <div>
        <dt>{t(pilot ? "admin.period" : "subscription.paid_period")}</dt>
        <dd>{period}</dd>
      </div>}
      {!pilot && <div>
        <dt>{t(subscription.cancel_scheduled ? "subscription.after_paid_period"
          : charge ? "subscription.next_charge" : "subscription.renewal_price")}</dt>
        <dd>
          {date && <><time dateTime={date}>{shortBillingDate(date)}</time>{" · "}</>}
          <strong>{money(next.price)}</strong>
          {subscription.cancel_scheduled
            ? <small>{t("subscription.cancelled_note")}</small>
            : <>
              {next.scheduled && <small>{t("subscription.scheduled_note", { plan: next.planName, seats: seatsLabel(next.seats) })}</small>}
              <small>{t(charge ? "subscription.autopay_enabled" : "subscription.manual_renewal")}</small>
            </>}
        </dd>
      </div>}
    </dl>
    {pilot && subscription.invitation?.discount_saved && <p className="order-hint">{t("subscription.discount_pilot")}</p>}
    <SeatSummary key={`${subscription.plan}:${subscription.seats}`} pilot={pilot} />
  </article>;
}
