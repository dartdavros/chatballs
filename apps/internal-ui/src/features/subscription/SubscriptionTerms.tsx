import { fmt, t } from "../../i18n";
import { StatusPill } from "../../shared/ui";
import { money, nextTerms, seatsLabel, type Subscription } from "./model";
import { SeatSummary } from "./SeatSummary";

// Текущие условия тарифа: план, стоимость, оплаченный период и следующая
// оплата (кадр 13 «Подписка» из design/cloud/03-subscription/01-current) и
// занятость операторских мест (кадр 20 «Управление подпиской»). Управляющие
// действия (смена тарифа, мест, продление и отмена) — отдельные срезы; здесь
// только условия, которые владелец видит сейчас.
export function SubscriptionTerms({ subscription }: { subscription: Subscription }) {
  const pilot = subscription.plan === "pilot";
  const next = nextTerms(subscription);
  return <article className="administration-card subscription-terms" aria-labelledby="subscription-plan-heading">
    <div className="subscription-card-heading">
      <h2 id="subscription-plan-heading">{t("subscription.plan_heading", { plan: subscription.plan_name })}</h2>
      <StatusPill status={subscription.terms_applied && !subscription.grace_until ? "healthy" : "pending"}
        label={subscription.grace_until ? t("subscription.grace", {date: fmt.fullDate(subscription.grace_until)})
          : t(subscription.terms_applied ? "subscription.status_active" : "subscription.applying")} />
    </div>
    <div className="subscription-price">
      <strong>{money(subscription.monthly_price)}</strong>
      <span>{t("subscription.per_month", { seats: seatsLabel(subscription.seats) })}</span>
    </div>
    <dl className="billing-period">
      <div>
        <dt>{t(pilot ? "admin.period" : "subscription.paid_period")}</dt>
        <dd>{t("subscription.period_range", {
          start: fmt.fullDate(subscription.period_start),
          end: fmt.fullDate(subscription.period_end),
        })}</dd>
      </div>
      {!pilot && <div>
        <dt>{subscription.cancel_scheduled ? t("subscription.after_paid_period") : t("subscription.next_payment")}</dt>
        <dd>
          <time dateTime={subscription.period_end}>{fmt.fullDate(subscription.period_end)}</time>
          {" · "}
          <strong>{money(next.price)}</strong>
          {subscription.cancel_scheduled
            ? <small>{t("subscription.cancelled_note")}</small>
            : <>
              {next.scheduled && <small>{t("subscription.scheduled_note", { plan: next.planName, seats: seatsLabel(next.seats) })}</small>}
              <small>{t(subscription.autopay?.enabled ? "subscription.autopay_enabled" : "subscription.manual_renewal")}</small>
            </>}
        </dd>
      </div>}
    </dl>
    <SeatSummary key={`${subscription.plan}:${subscription.seats}`} pilot={pilot} />
  </article>;
}
