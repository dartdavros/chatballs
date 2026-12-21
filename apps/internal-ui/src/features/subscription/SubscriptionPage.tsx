import { useCallback, useEffect, useRef, useState } from "react";
import { canAccess } from "../../auth/access";
import { t } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { EmptyState, LoadingState } from "../../shared/ui";
import type { SessionUser } from "../../types";
import { failureOf, fetchSubscription } from "./api";
import type { Subscription } from "./model";
import { RefundDialog } from "./RefundDialog";
import { selectedRequest, type PaymentRefund } from "./refund";
import { useRefundNavigation } from "./refundNavigation";
import { PaymentHistory } from "./PaymentHistory";
import { PendingOrder } from "./PendingOrder";
import { SubscriptionActions } from "./SubscriptionActions";
import { SubscriptionTerms } from "./SubscriptionTerms";
import { PortalDowngrade, type DowngradeStep } from "./PortalDowngrade";
import { PilotConnectionsPage } from "./PilotConnectionsPage";
import { connectionMode, usePilotConnectionNavigation, usePilotConnections } from "./pilotConnections";
import "./subscription.css";
import "./seat-selection.css";
import "./plan-change.css";
import "./seat-usage.css";
import "./order.css";
import "./refund.css";

// Раздел «Подписка» рабочего пространства (облачная поставка). Домашний экран
// раздела — текущие условия и история платежей; управление и оплата живут в
// отдельных срезах.
type View =
  | { kind: "loading" }
  | { kind: "ready"; subscription: Subscription }
  | { kind: "denied" }
  | { kind: "missing" }
  | { kind: "error" };

function portalStep(): DowngradeStep | null {
  const value = new URLSearchParams(window.location.search).get("portal-downgrade");
  return value === "quote" || value === "choose" || value === "result" ? value : null;
}

type Props = {
  user: SessionUser; openOrder: (orderId: string) => void; openDialogs?: () => void;
};

export function SubscriptionPage(props: Props) {
  const { user } = props;
  return <ScopedSubscription key={[user.id, user.organizationPublicId, user.deliveryMode, user.role].join(":")} {...props} />;
}

function ScopedSubscription({ user, openOrder, openDialogs }: Props) {
  const [view, setView] = useState<View>({ kind: "loading" });
  const [step, setStep] = useState(portalStep);
  const navigation = useRefundNavigation();
  const pilot = usePilotConnectionNavigation();
  const mode = view.kind === "ready" ? connectionMode(view.subscription) : null;
  const connections = usePilotConnections(view.kind === "ready" ? view.subscription.organization_id : null, mode);
  useEffect(() => {
    const sync = () => setStep(portalStep());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  function navigatePortal(next: DowngradeStep | null) {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("portal-downgrade", next);
    else url.searchParams.delete("portal-downgrade");
    history.pushState(history.state, "", url);
    setStep(next);
  }

  const generation = useRef(0);
  const load = useCallback((refresh = false) => {
    if (!canAccess(user, "subscription")) {
      setView({ kind: "denied" });
      return Promise.resolve();
    }
    const current = ++generation.current;
    if (!refresh) setView({ kind: "loading" });
    return fetchSubscription(user.organizationPublicId)
      .then(subscription => {
        if (current !== generation.current) return;
        setView(subscription.organization_id === user.organizationPublicId ? { kind: "ready", subscription } : { kind: "denied" });
      })
      .catch(error => {
        const kind = failureOf(error);
        if (current === generation.current && (!refresh || kind !== "error")) setView({ kind });
      });
  }, [user.organizationPublicId, user.deliveryMode, user.role]);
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

  const selectedPayment = view.kind === "ready" && view.subscription.payments.find(p => p.id === navigation.selection?.id);
  const request = selectedPayment && selectedRequest(selectedPayment, navigation.selection?.request);
  const watch = navigation.selection?.step === "refund-status" && request && (request.status === "requested" ||
    (request.status === "confirmed" && (request.payout.status !== "complete" || Boolean(request.access_ends_at && !request.access_applied_at))));
  useEffect(() => {
    if (!watch) return;
    const refresh = () => { if (!document.hidden) void load(true); };
    const interval = window.setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.clearInterval(interval); document.removeEventListener("visibilitychange", refresh); };
  }, [watch, load]);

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
  if (step && openDialogs) return <PortalDowngrade key={subscription.organization_id}
    subscription={subscription} accountId={user.id} organizationName={user.organizationName}
    step={step} navigate={navigatePortal} refresh={refresh} openDialogs={openDialogs} />;
  function received(refund: PaymentRefund) {
    setView(current => {
      if (current.kind !== "ready" || current.subscription.organization_id !== subscription.organization_id) return current;
      const payments = current.subscription.payments.map(payment => payment.id === refund.payment_id
        ? { ...payment, refund, refunds: [refund, ...(payment.refunds ?? []).filter(r => r.id !== refund.id)], refund_status: refund.status } : payment);
      return { kind: "ready", subscription: { ...current.subscription, payments } };
    });
    void load(true);
  }
  const waiting = subscription.order_id ?? (!subscription.terms_applied ? subscription.payments[0]?.order_id : null);
  return <div className="subscription-page">
    <header className="settings-head"><div><h2 id="subscription-heading" tabIndex={-1}>{t("subscription.title")}</h2></div></header>
    <SubscriptionTerms subscription={subscription} />
    {waiting ? <PendingOrder key={waiting} id={waiting} organization={subscription.organization_id}
      openOrder={openOrder} refresh={refresh} /> : <section className="administration-card">
      <SubscriptionActions subscription={subscription} onChanged={() => void load(true)} onUpgrade={openOrder}
        onPortalDowngrade={openDialogs ? () => navigatePortal("quote") : undefined}
        onPilotConnections={mode === "grace" || mode === "pilot" || connections.result?.selection?.groups.length
          ? () => pilot.navigate("status") : undefined}
        pilotConnectionsLabel={mode === "pilot" ? t("pilot_grace.pilot_title")
          : mode === "grace" ? t(subscription.plan === "base" ? "pilot_grace.base_title" : "pilot_grace.renewal_title") : undefined} />
    </section>}
    <PaymentHistory subscription={subscription}
      onRefund={(p, requestId) => navigation.navigate(requestId ? "refund-status" : "payment", p.id, requestId)} />
    <RefundDialog subscription={subscription} accountId={user.id} navigation={navigation}
      onReceived={received} onRefresh={() => void load(true)} openOrder={openOrder} />
  </div>;
}
