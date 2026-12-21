import { t } from "../../i18n";
import { StatusPill } from "../../shared/ui";
import { Button } from "../../shared/ui-controls";
import { invoiceLabel } from "./model";
import { PriceChange } from "./PriceChange";
import { currentInvoice, invoicePdfUrl, paymentStep, type Order } from "./order";

type Props = {
  order: Order; reprice: boolean; blocked: boolean;
  accept: () => void; retry: () => void; reload: () => void; openSubscription: () => void;
};

export function OrderOutcome({ order, reprice, blocked, accept, retry, reload, openSubscription }: Props) {
  const step = paymentStep(order);
  const invoice = currentInvoice(order);
  const back = <Button variant="secondary" onClick={openSubscription}>{t("subscription.order_to_subscription")}</Button>;

  if (step === "applied" || step === "received") return <section className="order-payment">
    <StatusPill status="healthy" label={t(step === "applied" ? "subscription.order_applied" : "subscription.order_received")} />
    <p className="order-hint">{t(step === "applied" ? "subscription.order_applied_hint" : "subscription.order_received_hint")}</p>
    <div className="order-actions">{back}</div>
    {invoice && <div className="order-actions">
      <span className="order-invoice-number">{t("subscription.invoice_number", { number: invoiceLabel(invoice) })}</span>
      <a className="secondary-button order-download" href={invoicePdfUrl(order.organization_id, order.order_id, invoice.id)}>
        {t("subscription.invoice_download")}
      </a>
    </div>}
  </section>;

  if (reprice || step === "reprice") {
    return <section className="order-payment">
      <StatusPill status="pending" label={t("subscription.order_reprice")} />
      <p className="order-hint">{t("subscription.order_reprice_hint")}</p>
      <Button variant="secondary" disabled={blocked} onClick={reload}>{t("subscription.order_check_status")}</Button>
    </section>;
  }

  if (step === "changed" && order.replacement_pricing) return <PriceChange
    before={order.pricing.due_rub} after={order.replacement_pricing.due_rub}
    blocked={blocked} accept={accept} later={openSubscription} />;

  if (step === "invoice" && invoice) return <section className="order-payment" aria-label={t("subscription.invoice_ready")}>
    <StatusPill status="pending" label={t("subscription.order_pending")} />
    <p className="order-invoice-number">{t("subscription.invoice_number", { number: invoiceLabel(invoice) })}</p>
    <div className="order-actions">
      <Button variant="primary" disabled={blocked} onClick={() => {
        window.open(invoicePdfUrl(order.organization_id, order.order_id, invoice.id), "_blank", "noopener,noreferrer");
      }}>{t("subscription.order_print")}</Button>
      <Button variant="secondary" disabled={blocked} onClick={reload}>{t("subscription.order_check")}</Button>
      {back}
    </div>
  </section>;

  if (step === "failed") return <section className="order-payment">
    <StatusPill status="error" label={t("subscription.order_declined")} />
    <div className="order-actions">
      <Button variant="primary" disabled={blocked} onClick={retry}>{t("subscription.order_retry")}</Button>
      {back}
    </div>
  </section>;

  const url = order.price_current && order.resume_payment_url;
  return <section className="order-payment">
    <StatusPill status="pending" label={t("subscription.order_pending")} />
    <p className="order-hint">{t(url ? "subscription.order_waiting"
      : order.invoices.length ? "subscription.invoice_checking" : "subscription.order_pending_hint")}</p>
    <div className="order-actions">
      {url ? <Button variant="primary" onClick={() => window.location.assign(url)}>{t("subscription.order_resume")}</Button>
        : <Button variant="secondary" onClick={reload}>{t("subscription.order_check_status")}</Button>}
      {back}
    </div>
  </section>;
}
