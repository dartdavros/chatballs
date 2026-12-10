import { useEffect, useRef, type CSSProperties } from "react";
import { ACCENT_SCALES } from "@chatballs/ui";
import { t } from "../../i18n";
import { EmptyState, LoadingState } from "../../shared/ui";
import { Button } from "../../shared/ui-controls";
import { money, type Subscription } from "./model";
import { billingDate } from "./TransitionSummary";
import { PilotConnectionForm } from "./PilotConnectionForm";
import { currentPlanNote, PilotConnectionStatus } from "./PilotConnectionStatus";
import { GraceRenewalStatus } from "./GraceRenewalStatus";
import { PilotAfterGraceStatus } from "./PilotAfterGraceStatus";
import type { ConnectionMode, ConnectionSelection, ConnectionStep } from "./pilotConnections";
import "./subscription-transition.css";
import "./pilot-connections.css";

const actionAccent = {
  "--portal-action-fill": ACCENT_SCALES.sky[700],
  "--portal-action-hover": ACCENT_SCALES.sky[800],
  "--portal-action-focus-dark": ACCENT_SCALES.sky[400],
} as CSSProperties;

function choiceNote(subscription: Subscription, mode: ConnectionMode, telegramOnly: boolean) {
  if (mode === "cancel") return currentPlanNote(subscription);
  if (mode === "grace") return currentPlanNote(subscription) + " " + t("pilot_grace.all_continue_if_renewed");
  const limit = t(telegramOnly ? "pilot_grace.pilot_limit_telegram" : "pilot_grace.pilot_limit");
  if (subscription.pilot_transition?.reason !== "grace") return limit;
  return t("pilot_grace.recovery_note", { date: billingDate(subscription.pilot_transition.at) }) + " " + limit;
}

export function PilotConnectionsPage({ subscription, organizationName, step, mode, data, navigate, retry, receive, refresh, openOrder }: {
  subscription: Subscription; organizationName: string; step: ConnectionStep; mode: ConnectionMode;
  data: { selection: ConnectionSelection | null } | null;
  navigate: (step: ConnectionStep | null) => void; retry: () => void;
  receive: (selection: ConnectionSelection) => void; refresh: () => Promise<void>;
  openOrder: (id: string) => void;
}) {
  const selection = data?.selection;
  const choiceGroups = selection?.groups.filter(group => mode !== "pilot" || group.selected_id === null) ?? [];
  const choosing = step === "choose" && (!selection || choiceGroups.length > 0);
  const choosingTelegram = choiceGroups.length === 1 && choiceGroups[0].provider === "TELEGRAM";
  const heading = choosing ? "pilot_connections.title" : mode === "pilot" ? "pilot_grace.pilot_title"
    : mode === "grace" ? subscription.plan === "base" ? "pilot_grace.base_title" : "pilot_grace.renewal_title"
      : "pilot_connections.cancelled";
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, [heading]);

  return <div className="subscription-page subscription-transition pilot-connections" style={actionAccent}>
    <header className="settings-head"><div>
      <h2 tabIndex={-1} ref={title} id="pilot-connections-heading">
        {t(heading)}
      </h2>
      <p>{t("subscription.portal_organization", { name: organizationName })}</p>
    </div></header>
    <article className={`administration-card pilot-connections-card${mode === "grace" && !choosing ? " renewal-grace-card" : ""}`}
      aria-labelledby="pilot-connections-heading">
      {data === null || selection?.applying ? <div role="status"><LoadingState variant="inline" /></div>
        : !selection ? <>
          <EmptyState title={t("subscription.load_failed")} />
          <div className="order-actions pilot-connection-actions">
            <Button variant="primary" onClick={retry}>{t("common.try_again")}</Button>
            <Button variant="secondary" onClick={() => navigate(null)}>{t("subscription.portal_back_subscription")}</Button>
          </div>
        </> : choosing ? <>
          <section className="order-summary">
            <div className="order-price-line">
              <h2>{mode === "pilot" ? t("subscription.portal_current", { plan: subscription.plan_name })
                : t("pilot_connections.starts", { date: billingDate(subscription.grace_until ?? subscription.period_end) })}</h2>
              <div className="order-total"><strong>{money(0)}</strong><span>{t("subscription.portal_per_month")}</span></div>
            </div>
            <p className="portal-current-note">{choiceNote(subscription, mode, choosingTelegram)}</p>
          </section>
          <PilotConnectionForm organizationId={subscription.organization_id}
            selection={{ ...selection, groups: choiceGroups }} restore={mode === "pilot"}
            onBack={() => navigate("status")} onSaved={saved => { receive(saved); navigate("status"); }} />
        </> : mode === "grace" ? <GraceRenewalStatus subscription={subscription} selection={selection}
          openChoice={() => navigate("choose")} openOrder={openOrder} refresh={refresh} />
          : mode === "pilot" ? <PilotAfterGraceStatus subscription={subscription} selection={selection}
            openChoice={() => navigate("choose")} onOperatorsSaved={retry} />
          : <PilotConnectionStatus subscription={subscription} selection={selection} onEdit={() => navigate("choose")}
          onClose={() => navigate(null)} onWithdrawn={async () => { await refresh(); navigate(null); }} />}
    </article>
  </div>;
}
