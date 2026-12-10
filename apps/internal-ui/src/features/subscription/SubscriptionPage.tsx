import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { EmptyState, LoadingState, StatusPill } from "../../shared/ui";
import type { SessionUser } from "../../types";
import { failureOf, fetchSubscription } from "./api";
import type { Subscription, SubscriptionPayment } from "./model";
import { PaymentHistory } from "./PaymentHistory";
import { orderPath } from "./order";
import { SubscriptionActions } from "./SubscriptionActions";
import { SubscriptionTerms } from "./SubscriptionTerms";
import { PilotConnectionsPage } from "./PilotConnectionsPage";
import { connectionMode, usePilotConnectionNavigation, usePilotConnections } from "./pilotConnections";
import "./subscription.css";
import "./order.css";

// Раздел «Подписка» рабочего пространства (облачная поставка). Домашний экран
// раздела — текущие условия и история платежей; управление и оплата живут в
// отдельных срезах.
type View =
  | { kind: "loading" }
  | { kind: "ready"; subscription: Subscription }
  | { kind: "denied" }
  | { kind: "missing" }
  | { kind: "error" };

export function SubscriptionPage({ user, openOrder }: { user: SessionUser; openOrder: (orderId: string) => void }) {
  const [view, setView] = useState<View>({ kind: "loading" });
  const [refundPayment, setRefundPayment] = useState<SubscriptionPayment | null>(null);

  const pilot = usePilotConnectionNavigation();
  const mode = view.kind === "ready" ? connectionMode(view.subscription) : null;
  const connections = usePilotConnections(view.kind === "ready" ? view.subscription.organization_id : null, mode);

  const generation = useRef(0);
  const load = useCallback((refresh = false) => {
    const current = ++generation.current;
    if (!refresh) setView({ kind: "loading" });
    return fetchSubscription(user.organizationPublicId)
      .then(subscription => { if (current === generation.current) setView({ kind: "ready", subscription }); })
      .catch(error => {
        const kind = failureOf(error);
        if (current === generation.current && (!refresh || kind !== "error")) setView({ kind });
      });
  }, [user.organizationPublicId]);
  const refresh = useCallback(() => load(true), [load]);

  useEffect(() => {
    if (mode !== "grace" || !pilot.step) return;
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 5000);
    return () => window.clearInterval(timer);
  }, [mode, pilot.step, refresh]);

  useEffect(() => {
    void load();
    const restored = (event: PageTransitionEvent) => { if (event.persisted) void load(true); };
    window.addEventListener("pageshow", restored);
    return () => { ++generation.current; window.removeEventListener("pageshow", restored); };
  }, [load]);

  if (view.kind === "loading") {
    return <div className="subscription-page">
      <header className="settings-head"><div><h2>{t("subscription.title")}</h2></div></header>
      <div className="administration-card subscription-state" role="status"><LoadingState variant="inline" /></div>
    </div>;
  }

  if (view.kind !== "ready") {
    const title = view.kind === "denied" ? t("subscription.denied")
      : view.kind === "missing" ? t("subscription.not_found")
      : t("subscription.load_failed");
    return <div className="subscription-page">
      <header className="settings-head"><div><h2>{t("subscription.title")}</h2></div></header>
      <div className="administration-card subscription-state">
        <EmptyState title={title} />
        {view.kind === "error" && <Button variant="secondary" onClick={() => load()}>{t("common.try_again")}</Button>}
      </div>
    </div>;
  }

  const { subscription } = view;
  if (pilot.step && mode) return <PilotConnectionsPage key={subscription.organization_id + mode}
    subscription={subscription} organizationName={user.organizationName} step={pilot.step} mode={mode} data={connections.result}
    navigate={pilot.navigate} retry={connections.retry} receive={connections.receive} refresh={refresh} openOrder={openOrder} />;
  return <div className="subscription-page">
    <header className="settings-head"><div><h2>{t("subscription.title")}</h2></div></header>
    <SubscriptionTerms subscription={subscription} />
    <section className="administration-card">
      <SubscriptionActions subscription={subscription} refundPayment={refundPayment}
        onRefundClosed={() => setRefundPayment(null)} onChanged={() => void load(true)} onUpgrade={openOrder}
        onPilotConnections={mode === "grace" || mode === "pilot" || connections.result?.selection?.groups.length
          ? () => pilot.navigate("status") : undefined}
        pilotConnectionsLabel={mode === "pilot" ? t("pilot_grace.pilot_title")
          : mode === "grace" ? t(subscription.plan === "base" ? "pilot_grace.base_title" : "pilot_grace.renewal_title") : undefined} />
    </section>
    {subscription.order_id && <section className="administration-card order-pending" aria-label={t("subscription.order_pending")}>
      <div className="subscription-card-heading">
        <h2>{t("subscription.order_title")}</h2>
        <StatusPill status="pending" label={t("subscription.order_pending")} />
      </div>
      <p className="order-hint">{t("subscription.order_pending_hint")}</p>
      <div className="order-actions">
        <a className="primary-button order-download" href={orderPath(subscription.organization_id, subscription.order_id)}>
          {t("subscription.order_open")}
        </a>
      </div>
    </section>}
    <PaymentHistory subscription={subscription} onRefund={setRefundPayment} />
  </div>;
}
