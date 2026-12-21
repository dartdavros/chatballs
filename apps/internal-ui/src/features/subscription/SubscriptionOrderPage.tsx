import { useEffect, useState } from "react";
import { canAccess } from "../../auth/access";
import { t } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { EmptyState, LoadingState } from "../../shared/ui";
import type { SessionUser } from "../../types";
import { failureOf, type SubscriptionFailure } from "./api";
import { fetchOrder, type Order } from "./order";
import { validPrice } from "./pricing";
import { OrderCard } from "./OrderCard";
import "./order.css";

type Props = { user: SessionUser; orderId: string; openSubscription: () => void };
type View = { kind: "loading" | SubscriptionFailure } | { kind: "ready"; order: Order };

export function SubscriptionOrderPage(props: Props) {
  const { user, orderId } = props;
  return <ScopedOrder key={[user.id, user.organizationPublicId, user.role, user.deliveryMode, orderId].join(":")} {...props} />;
}

function ScopedOrder({ user, orderId, openSubscription }: Props) {
  const [view, setView] = useState<View>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const organizationId = user.organizationPublicId;
  const allowed = canAccess(user, "subscriptionOrder");

  function reload() {
    setView({ kind: "loading" });
    setAttempt(value => value + 1);
  }

  function receive(order: Order) {
    if (order.organization_id !== organizationId || order.order_id !== orderId) setView({ kind: "denied" });
    else if (!order.invitation || !validPrice(order.pricing) ||
      (order.replacement_pricing && !validPrice(order.replacement_pricing)) ||
      (order.next_payment && !validPrice(order.next_payment.pricing))) {
      setView({ kind: "error" });
    } else setView({ kind: "ready", order });
  }

  useEffect(() => {
    if (!allowed) { setView({ kind: "denied" }); return; }
    let active = true;
    fetchOrder(organizationId, orderId)
      .then(order => { if (active) receive(order); })
      .catch(error => { if (active) setView({ kind: failureOf(error) }); });
    const restore = (event: PageTransitionEvent) => { if (event.persisted) reload(); };
    window.addEventListener("pageshow", restore);
    return () => { active = false; window.removeEventListener("pageshow", restore); };
  }, [organizationId, orderId, attempt, allowed]);

  if (view.kind === "ready") {
    return <OrderCard order={view.order} organization={user.organizationName} receive={receive} reload={reload}
      openSubscription={openSubscription} />;
  }

  const title = view.kind === "denied" ? t("subscription.order_denied")
    : view.kind === "missing" ? t("subscription.order_missing") : t("subscription.order_load_failed");
  return <div className="subscription-page">
    <header className="settings-head"><div><h2>{t("subscription.order_title")}</h2></div></header>
    <div className="administration-card order-card subscription-state">
      {view.kind === "loading" ? <LoadingState variant="inline" /> : <>
        <EmptyState title={title} />
        {view.kind !== "denied" && <Button variant="secondary" onClick={reload}>{t("common.try_again")}</Button>}
      </>}
    </div>
  </div>;
}
