import { useCallback, useEffect, useState } from "react";
import { t } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { EmptyState, LoadingState, StatusPill } from "../../shared/ui";
import type { SessionUser } from "../../types";
import { failureOf } from "./api";
import { OrderSummary } from "./OrderSummary";
import { PaymentChoice } from "./PaymentChoice";
import { fetchOrder, hasPendingPayment, invoicePdfUrl, orderStage, type Order } from "./order";
import "./order.css";

// Оплата заказа подписки (набор 2 `design/cloud/02-payment`). Сюда возвращает
// ЮKassa после платежа; состояние берётся только из заказа, а не из факта
// возврата браузера.
type View =
  | { kind: "loading" }
  | { kind: "denied" }
  | { kind: "missing" }
  | { kind: "error" }
  | { kind: "ready"; order: Order };

export function SubscriptionOrderPage({ user, orderId, openSubscription }: {
  user: SessionUser; orderId: string; openSubscription: () => void;
}) {
  const [view, setView] = useState<View>({ kind: "loading" });

  const load = useCallback(() => {
    setView({ kind: "loading" });
    let cancelled = false;
    fetchOrder(user.organizationPublicId, orderId)
      .then((order) => { if (!cancelled) setView({ kind: "ready", order }); })
      .catch((error) => { if (!cancelled) setView({ kind: failureOf(error) }); });
    return () => { cancelled = true; };
  }, [user.organizationPublicId, orderId]);

  useEffect(() => load(), [load]);

  if (view.kind === "loading") {
    return <div className="subscription-page">
      <header className="settings-head"><div><h2>{t("subscription.order_title")}</h2></div></header>
      <div className="administration-card order-card subscription-state" role="status"><LoadingState variant="inline" /></div>
    </div>;
  }

  if (view.kind !== "ready") {
    const title = view.kind === "denied" ? t("subscription.order_denied")
      : view.kind === "missing" ? t("subscription.order_missing")
      : t("subscription.order_load_failed");
    return <div className="subscription-page">
      <header className="settings-head"><div><h2>{t("subscription.order_title")}</h2></div></header>
      <div className="administration-card order-card subscription-state">
        <EmptyState title={title} />
        {view.kind !== "denied" && <Button variant="secondary" onClick={() => load()}>{t("common.try_again")}</Button>}
      </div>
    </div>;
  }

  const order = view.order;
  const stage = orderStage(order);
  const paid = stage !== "pending";
  const heading = order.kind === "upgrade" ? t("subscription.order_change_title") : t("subscription.order_initial_title");
  return <div className="subscription-page">
    <header className="settings-head"><div><h2>{heading}</h2></div></header>
    <article className="administration-card order-card">
      <OrderSummary order={order} paid={paid} />
      {stage === "applied" ? <OrderStatus status="healthy" title={t("subscription.order_applied")}
        hint={t("subscription.order_applied_hint")} action={openSubscription} actionLabel={t("subscription.order_to_subscription")} />
        : stage === "received" ? <OrderStatus status="healthy" title={t("subscription.order_received")}
          hint={t("subscription.order_received_hint")} action={openSubscription} actionLabel={t("subscription.order_to_subscription")} />
          : order.invoices.length > 0 ? <InvoiceIssued order={order} openSubscription={openSubscription} />
            : hasPendingPayment(order) ? <OrderStatus status="pending" title={t("subscription.order_pending")}
              hint={t("subscription.order_pending_hint")} action={() => {
                if (order.resume_payment_url) window.location.assign(order.resume_payment_url); else load();
              }} actionLabel={t(order.resume_payment_url ? "subscription.order_resume" : "subscription.order_check")} />
              : <PaymentChoice order={order} onChanged={() => load()} openSubscription={openSubscription} />}
      {paid && order.invoices.map(invoice => <div className="order-actions" key={invoice.id}>
        <span className="order-invoice-number">{t("subscription.invoice_number", { number: invoice.number })}</span>
        <InvoiceDownload order={order} id={invoice.id} />
      </div>)}
    </article>
  </div>;
}

function OrderStatus({ status, title, hint, action, actionLabel }: {
  status: "healthy" | "pending"; title: string; hint: string; action: () => void; actionLabel: string;
}) {
  return <section className="order-payment" aria-label={title}>
    <StatusPill status={status} label={title} />
    <p className="order-hint">{hint}</p>
    <div className="order-actions"><Button variant="secondary" onClick={action}>{actionLabel}</Button></div>
  </section>;
}

function InvoiceIssued({ order, openSubscription }: { order: Order; openSubscription: () => void }) {
  const invoice = order.invoices[0];
  return <section className="order-payment" aria-label={t("subscription.invoice_ready")}>
    <StatusPill status="pending" label={t("subscription.order_pending")} />
    <p className="order-invoice-number">{t("subscription.invoice_number", { number: invoice.number })}</p>
    <p className="order-hint">{t("subscription.order_pending_hint")}</p>
    <div className="order-actions">
      <InvoiceDownload order={order} id={invoice.id} />
      <Button variant="secondary" onClick={openSubscription}>{t("subscription.order_to_subscription")}</Button>
    </div>
  </section>;
}

function InvoiceDownload({ order, id }: { order: Order; id: string }) {
  return <a className="secondary-button order-download" href={invoicePdfUrl(order.organization_id, order.order_id, id)}>
    {t("subscription.invoice_download")}
  </a>;
}
