import { fmt, t } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { money, type Subscription } from "./model";
import { billingDate } from "./TransitionSummary";
import { historyFrom } from "./quote";
import type { ConnectionSelection } from "./pilotConnections";
import { PilotOperators } from "./PilotOperators";

export function PilotAfterGraceStatus({ subscription, selection, openChoice, onOperatorsSaved }: {
  subscription: Subscription; selection: ConnectionSelection; openChoice: () => void; onOperatorsSaved: () => void;
}) {
  const transition = subscription.pilot_transition;
  const at = transition?.at ?? subscription.period_start;
  const history = subscription.history_months ? historyFrom(at, subscription.history_months) : null;
  const missing = selection.groups.filter(group => group.selected_id === null);
  const portalNames = selection.portal_names ?? [];
  const note = transition?.reason === "grace"
    ? transition.previous_plan === "base" ? "pilot_grace.grace_ended_base" : "pilot_grace.grace_ended"
    : "pilot_grace.cancellation_applied";
  return <>
    <header className="order-summary">
      <div className="order-price-line">
        <div><h2>{t("subscription.portal_current", { plan: subscription.plan_name })}</h2><p>{t("pilot_grace.operator_limit")}</p></div>
        <div className="order-total"><strong>{money(subscription.monthly_price)}</strong>
          <span>{t("subscription.portal_per_month")}</span></div>
      </div>
      <p className="portal-current-note">{t(note, { date: billingDate(at) })}</p>
    </header>
    <div className="pilot-grace-terms pilot-after-grace-terms">
      <dl className="billing-period">
        {subscription.incoming_volume != null && <div><dt>{t("pilot_grace.incoming")}</dt>
          <dd>{t("pilot_grace.incoming_volume", { amount: fmt.number(subscription.incoming_volume) })}</dd></div>}
        {portalNames.length > 0 && <div><dt>{t("pilot_grace.portal")}</dt>
          <dd>{new Intl.ListFormat(fmt.tag()).format(portalNames)}
            {Boolean(selection.hidden_portals) && <small>{t(selection.hidden_portals === 2
              ? "pilot_grace.hidden_two_portals" : "pilot_grace.hidden_portals")}</small>}</dd></div>}
        {selection.groups.map(group => {
          const provider = group.provider.toLowerCase() as Lowercase<typeof group.provider>;
          const current = group.options.find(option => option.id === group.selected_id);
          return <div key={group.provider}>
            <dt>{t(`pilot_grace.provider_${provider}`)}</dt>
            <dd>{current ? t("pilot_grace.active_connection", { name: current.name }) : t(group.options.length === 3
              ? "pilot_grace.three_paused" : "pilot_grace.all_paused")}
              <small>{t(current ? group.options.length === 3 ? "pilot_grace.two_paused" : "pilot_grace.other_paused"
                : "pilot_grace.settings_saved")}</small>
              {missing[0]?.provider === group.provider && <div className="order-actions pilot-inline-choice">
                <Button variant="secondary" onClick={openChoice}>{t("pilot_connections.choose")}</Button>
              </div>}
            </dd>
          </div>;
        })}
        {selection.email_continues && <div><dt>{t("pilot_grace.provider_email")}</dt><dd>{t("pilot_grace.email_continues")}</dd></div>}
        {history && <div><dt>{t("pilot_grace.history")}</dt>
          <dd>{t("subscription.portal_history_since", { date: billingDate(history) })}
            {subscription.history_months === 3 && <small>{t("pilot_grace.history_at_transition")}</small>}</dd></div>}
      </dl>
    </div>
    {transition?.reason === "grace" && selection.operators && selection.operators.items.length > 0 &&
      <PilotOperators organizationId={subscription.organization_id} selection={selection.operators}
        onSaved={onOperatorsSaved} />}
  </>;
}
