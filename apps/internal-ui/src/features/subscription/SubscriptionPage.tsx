import { useCallback, useEffect, useState } from "react";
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

  const load = useCallback(() => {
    setView({ kind: "loading" });
    let cancelled = false;
    fetchSubscription(user.organizationPublicId)
      .then((subscription) => { if (!cancelled) setView({ kind: "ready", subscription }); })
      .catch((error) => { if (!cancelled) setView({ kind: failureOf(error) }); });
    return () => { cancelled = true; };
  }, [user.organizationPublicId]);

  useEffect(() => load(), [load]);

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
  return <div className="subscription-page">
    <header className="settings-head"><div><h2>{t("subscription.title")}</h2></div></header>
    <SubscriptionTerms subscription={subscription} />
    <section className="administration-card">
      <SubscriptionActions subscription={subscription} refundPayment={refundPayment}
        onRefundClosed={() => setRefundPayment(null)} onChanged={() => load()} onUpgrade={openOrder} />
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
