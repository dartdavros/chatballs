import type { ReactNode } from "react";
import { fmt, t, tn } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { type CloudPlan } from "./management";
import { currentPrice as periodPrice, money, nextTerms, seatsLabel, type Subscription } from "./model";
import { historyFrom } from "./quote";
import { billingDate, DowngradeSummary } from "./TransitionSummary";

export function HistoryTerm({ starts, months, quote, applied }: {
  starts: string; months: number; quote?: boolean; applied?: boolean;
}) {
  const date = historyFrom(starts, months);
  return <div><dt>{t(quote ? "subscription.history_term_title" : "subscription.portal_history")}</dt>
    <dd>{date && t(quote ? "subscription.portal_history_at" : "subscription.portal_history_since", { date: billingDate(date) })}
      <small>{t(quote ? "subscription.portal_history_shortened" : applied
        ? "subscription.portal_history_active" : "subscription.portal_history_future")}</small></dd>
  </div>;
}

export function PortalEffects({ count, names, context = "scheduled" }: {
  count: number; names?: string[]; context?: "quote" | "choice" | "scheduled" | "applied";
}) {
  if (count < 1) return null;
  const list = names?.map(name => t("subscription.portal_quoted_name", { name }))
    .join(t("subscription.portal_join_names"));
  const subject = count === 2 ? t("subscription.portal_other_two") : tn("plural.portals", count);
  const effect = list ? t("subscription.portal_named_effects", { list }) :
    context === "choice" && count === 2 ? t("subscription.portal_choice_effects") :
    context === "quote" && count === 2 ? t("subscription.portal_quote_effects") :
    t(context === "applied" ? "subscription.portal_effects_applied" : "subscription.portal_effects", { subject });
  const content = context === "applied" ? t("subscription.portal_content_kept") :
    context === "scheduled" ? t("subscription.portal_content_scheduled") : t("subscription.portal_content_keeps");
  return <>{effect} {content}</>;
}

export function DowngradeQuote({ subscription, base, count, seats, amount, busy, error, back, next }: {
  subscription: Subscription; base: CloudPlan; count: number; seats: number; amount: number | string; busy: boolean; error: ReactNode;
  back: () => void; next: () => void;
}) {
  const currentPrice = money(periodPrice(subscription)).replaceAll(" ", "\u00a0");
  return <>
    <DowngradeSummary plan={base} seats={seats} amount={amount} />
    <dl className="billing-period">
      <div><dt>{t("subscription.plan_date_scheduled")}</dt>
        <dd><strong><time dateTime={subscription.period_end}>{billingDate(subscription.period_end)}</time></strong>
          <small>{t("subscription.portal_current_until", { price: currentPrice })}</small></dd></div>
      <div><dt>{t("subscription.portal_seats_connections")}</dt>
        <dd>{t("subscription.portal_seats_unchanged", { count: fmt.number(seats) })}</dd></div>
      {count > 1 && <div><dt>{t("subscription.portal_help")}</dt>
        <dd>{count === 3 ? t("subscription.portal_only_one_of_three")
          : t("subscription.portal_only_one", { count: fmt.number(count) })}
          <small><PortalEffects context="quote" count={count - 1} /></small></dd></div>}
      <HistoryTerm starts={subscription.period_end} months={base.history_months} quote />
      <div><dt>{t("subscription.portal_team_work")}</dt>
        <dd>{t("subscription.portal_work_kept")}<small>{t("subscription.portal_work_removed")}</small></dd></div>
    </dl>
    <footer className="downgrade-footer">
      <p className="order-hint">{t("subscription.portal_no_payment")}</p>
      {error}
      <div className="order-actions">
        <Button variant="primary" disabled={busy} onClick={next}>
          {t(count > 1 ? "subscription.portal_choose_action" : "subscription.portal_schedule_action")}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={back}>{t("subscription.portal_back_subscription")}</Button>
      </div>
    </footer>
  </>;
}

export function DowngradeResult({ subscription, base, portalName, otherCount, applied, openDialogs }: {
  subscription: Subscription; base: CloudPlan; portalName: string; otherCount: number;
  applied: boolean; openDialogs: () => void;
}) {
  const seats = applied ? subscription.seats : subscription.pending_seats ?? subscription.seats;
  const periodStart = applied ? subscription.period_start : subscription.period_end;
  const price = applied ? periodPrice(subscription) : nextTerms(subscription).price;
  return <>
    <DowngradeSummary current plan={applied ? base : { name: subscription.plan_name,
      seat_price: subscription.monthly_price / subscription.seats }} seats={subscription.seats}
      amount={periodPrice(subscription)} note={applied ? undefined : t("subscription.portal_schedule_note")} />
    <section className="scheduled-terms">
      {!applied && <h2>{t("subscription.portal_base_from", { date: billingDate(periodStart) })}</h2>}
      <dl className="billing-period">
        {applied ? <>
          <div><dt>{t("subscription.portal_paid_period")}</dt>
            <dd>{t("subscription.portal_period_between", { start: billingDate(periodStart),
              end: billingDate(subscription.period_end) })}<small>{t("subscription.portal_received", { price: money(price) })}</small></dd></div>
          <div><dt>{t("subscription.portal_next_payment")}</dt>
            <dd><time dateTime={subscription.period_end}>{billingDate(subscription.period_end)}</time>
              {" · "}<strong>{money(price)}</strong>
              {!subscription.autopay?.enabled && <small>{t("subscription.portal_manual_note")}</small>}</dd></div>
        </> : <div><dt>{t(subscription.autopay?.enabled ? "subscription.portal_next_payment" : "subscription.portal_manual")}</dt>
          <dd><strong>{t("subscription.portal_monthly_value", { price: money(price) })}</strong>
            <small>{seatsLabel(seats)} × {money(base.seat_price)}</small></dd></div>}
        <div><dt>{t("subscription.portal_public")}</dt><dd>{portalName}
          <small><PortalEffects count={otherCount} context={applied ? "applied" : "scheduled"} /></small></dd></div>
        <HistoryTerm starts={periodStart} months={base.history_months} applied={applied} />
      </dl>
    </section>
    <div className="order-actions"><Button variant="primary" onClick={openDialogs}>{t("subscription.portal_to_dialogs")}</Button></div>
  </>;
}
