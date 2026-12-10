import { useEffect, useState } from "react";
import { fmt, t, tn } from "../../i18n";
import { LoadingState } from "../../shared/ui";
import { Button } from "../../shared/ui-controls";
import { money, type Subscription } from "./model";
import { fetchOrder, hasPendingPayment, orderStage, type Order } from "./order";
import { PaymentChoice } from "./PaymentChoice";
import { billingDate } from "./TransitionSummary";
import type { ConnectionSelection } from "./pilotConnections";
import "./pilot-grace.css";

type Props = {
  subscription: Subscription; selection: ConnectionSelection;
  openChoice: () => void; openOrder: (id: string) => void; refresh: () => Promise<void>;
};

function graceSummary(subscription: Subscription, selection: ConnectionSelection) {
  const telegramOnly = selection.groups.length === 1 && selection.groups[0].provider === "TELEGRAM";
  const names = selection.groups.flatMap(group => {
    const option = group.options.find(item => item.id === group.selected_id);
    return option ? [t("subscription.portal_quoted_name", { name: option.name })] : [];
  });
  if (!names.length) return t(telegramOnly ? "pilot_grace.choose_telegram_in_advance" : "pilot_grace.choose_in_advance");
  return t(telegramOnly ? subscription.plan === "base" ? "pilot_grace.saved_base_telegram" : "pilot_grace.saved_telegram"
    : "pilot_grace.saved", { connections: new Intl.ListFormat(fmt.tag()).format(names) });
}

export function GraceRenewalStatus({ subscription, selection, openChoice, openOrder, refresh }: Props) {
  const [fetchedOrder, setOrder] = useState<Order | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const orderId = subscription.grace_order_id;
  const orgId = subscription.organization_id;
  const order = fetchedOrder?.order_id === orderId ? fetchedOrder : null;
  const seats = order?.seats ?? subscription.seats;
  const price = order?.amount ?? subscription.pending_price ?? subscription.monthly_price;
  const choiceAction = selection.groups.length ? <Button variant="secondary" onClick={openChoice}>
    {t(selection.groups.every(group => group.selected_id !== null) ? "pilot_connections.edit" : "pilot_connections.choose")}
  </Button> : null;

  useEffect(() => {
    if (!orderId) return;
    let active = true;
    setFailed(false);
    fetchOrder(orgId, orderId).then(
      value => { if (active) setOrder(value); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [orderId, orgId, attempt]);

  const range = order?.period_start && order.period_end && t("subscription.period_range", {
    start: billingDate(order.period_start), end: billingDate(order.period_end),
  });
  return <>
    <header className="order-summary">
      <div className="order-price-line">
        <div><h2>{t("pilot_grace.amount_due")}</h2><p>{t("subscription.portal_seat_price", {
          seats: tn("plural.portal_operator_seats", seats), price: money(order?.seat_price ?? price / Math.max(seats, 1)),
        })}</p></div>
        <div className="order-total"><strong>{money(price)}</strong></div>
      </div>
      <p className="portal-current-note">{t("pilot_grace.payment_missed", { date: billingDate(subscription.period_end) })}</p>
    </header>
    <div className="pilot-grace-terms">
      <dl className="billing-period">
        <div><dt>{t("pilot_grace.deadline")}</dt>
          <dd><strong>{t("pilot_grace.until", { date: billingDate(subscription.grace_until!) })}</strong>
            <small>{t(subscription.plan === "base" && subscription.seats === 6 ? "pilot_grace.base_terms" : "pilot_grace.terms")}</small>
            {selection.groups.length > 0 && <small className="pilot-grace-selection">{graceSummary(subscription, selection)}</small>}
          </dd></div>
        {range && <div><dt>{t("pilot_grace.conditions_if_renewed")}</dt>
          <dd>{range}<small>{t("pilot_grace.renewal_dates")}</small></dd></div>}
      </dl>
    </div>
    {order && orderStage(order) === "pending" && !hasPendingPayment(order) && !order.invoices.length
      ? <PaymentChoice order={order} onChanged={() => setAttempt(value => value + 1)}
        openSubscription={() => setAttempt(value => value + 1)}
        grace={{ secondary: choiceAction, autopayEnabled: Boolean(subscription.autopay?.enabled) }} />
      : <div className="order-actions pilot-connection-actions">
        {order ? <Button variant="primary" onClick={() => openOrder(order.order_id)}>{t("subscription.order_open")}</Button>
          : failed || !orderId ? <Button variant="primary" onClick={() => {
            setAttempt(value => value + 1); void refresh();
          }}>{t("common.try_again")}</Button> : <LoadingState variant="inline" />}
        {choiceAction}
      </div>}
  </>;
}
