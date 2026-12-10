import { useState } from "react";
import { t } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { withdrawCancel } from "./management";
import { money, type Subscription } from "./model";
import { billingDate, DowngradeSummary } from "./TransitionSummary";
import type { ConnectionSelection } from "./pilotConnections";

export function currentPlanNote(subscription: Subscription) {
  const key = subscription.plan === "team" || subscription.plan === "base"
    ? "pilot_connections.current_note" : "pilot_connections.current_note_plan";
  return t(key, { plan: subscription.plan_name });
}

export function PilotConnectionStatus({ subscription, selection, onEdit, onClose, onWithdrawn }: {
  subscription: Subscription; selection: ConnectionSelection; onEdit: () => void;
  onClose: () => void; onWithdrawn: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const kept = selection.groups.flatMap(group => {
    const option = group.options.find(item => item.id === group.selected_id);
    return option ? [{ provider: group.provider, ...option }] : [];
  });
  const telegramOnly = selection.groups.length === 1 && selection.groups[0].provider === "TELEGRAM";
  const hasSelection = kept.length > 0 && kept.length === selection.groups.length;

  async function withdraw() {
    setBusy(true);
    setFailed(false);
    try {
      await withdrawCancel(subscription.organization_id);
      await onWithdrawn();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <DowngradeSummary current plan={{ name: subscription.plan_name, seat_price: subscription.monthly_price / subscription.seats }}
      seats={subscription.seats} amount={subscription.monthly_price} />
    <div className="pilot-period">
      <dl className="billing-period">
        <div><dt>{t("subscription.paid_period")}</dt><dd>{t("subscription.period_range", {
          start: billingDate(subscription.period_start), end: billingDate(subscription.period_end),
        })}</dd></div>
        <div><dt>{t("pilot_connections.transition")}</dt>
          <dd><time dateTime={subscription.period_end}>{billingDate(subscription.period_end)}</time>
            {" · "}<strong>{money(0)} {t("subscription.portal_per_month")}</strong>
            <small>{currentPlanNote(subscription)} {t("pilot_connections.no_grace")}</small></dd></div>
      </dl>
    </div>
    {selection.groups.length > 0 && <section className="pilot-resources" aria-labelledby="pilot-resources-heading">
      <h2 id="pilot-resources-heading">{t("pilot_connections.resources")}</h2>
      {kept.map(item => <p key={item.id} className="order-hint">{t(item.provider === "TELEGRAM"
        ? "pilot_connections.saved_telegram" : "pilot_connections.saved", { name: item.name })}</p>)}
      {!hasSelection && <p className="order-hint">{t(telegramOnly
        ? "pilot_connections.waiting_telegram" : "pilot_connections.waiting")}</p>}
      {selection.email_continues && <p className="order-hint">{t("pilot_connections.email_continues")}</p>}
      <div className="order-actions pilot-connection-actions">
        <Button variant="secondary" disabled={busy} onClick={onEdit}>
          {t(hasSelection ? "pilot_connections.edit" : "pilot_connections.choose")}
        </Button>
      </div>
    </section>}
    {failed && <p className="order-error" role="alert">{t("subscription.manage_failed")}</p>}
    <div className="order-actions pilot-connection-actions pilot-status-footer">
      <Button variant="primary" disabled={busy} onClick={() => void withdraw()}>{t("subscription.renewal_withdraw_action")}</Button>
      <Button variant="secondary" disabled={busy} onClick={onClose}>{t("subscription.portal_back_subscription")}</Button>
    </div>
  </>;
}
