import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import { t } from "../../i18n";
import { acceptPrice, applyCode, currentInvoice, paymentStep, type Order } from "./order";
import { InvoiceForm } from "./InvoiceForm";
import { OrderOutcome } from "./OrderOutcome";
import { OrderPromo } from "./OrderPromo";
import { OrderSummary } from "./OrderSummary";
import { PaymentChoice } from "./PaymentChoice";
import type { InvitationStatus } from "./pricing";

type Props = {
  order: Order;
  organization: string;
  receive: (order: Order) => void;
  reload: () => void;
  openSubscription: () => void;
};

export function OrderCard({ order, organization, receive, reload, openSubscription }: Props) {
  const [status, setStatus] = useState<InvitationStatus>(order.invitation.status);
  const [busy, setBusy] = useState<"check" | "accept" | "pay" | null>(null);
  const [retry, setRetry] = useState(false);
  const [reprice, setReprice] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const step = paymentStep(order);
  const paid = step === "received" || step === "applied";
  const invoice = reprice ? undefined : currentInvoice(order);
  const heading = invoice ? t("subscription.invoice_number", { number: invoice.number })
    : t(order.kind === "upgrade" ? "subscription.order_change_title" : "subscription.order_initial_title");
  const promoStatus = status === "eligible" && !order.invitation.discount_saved &&
    (order.replacement_pricing ?? order.pricing).discount_rub === "0.00" ? "none" : status;
  const showPromo = order.kind === "first" && !paid && (!reprice || busy === "check") &&
    (step === "open" || step === "failed" || step === "invoice" || step === "changed");
  const editable = showPromo && order.invitation.editable && order.invoice_status !== "confirm_price";
  const blocked = busy !== null || (editable && status === "unavailable" && !order.invitation.discount_saved);

  async function check(code: string) {
    if (busy || !editable) return;
    setBusy("check");
    if (invoice) setReprice(true);
    try {
      const result = await applyCode(order, code);
      if (!active.current) return;
      setStatus(result.status);
      receive(result.order);
      setReprice(Boolean(invoice && result.order.invoice_status === "confirm_price"));
    } catch (error) {
      if (!active.current) return;
      if (error instanceof ApiError && error.status === 400) setReprice(false);
      if (error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) reload();
      else setStatus(error instanceof ApiError && error.status === 400 ? "invalid" : "unavailable");
    } finally {
      setBusy(null);
    }
  }

  async function accept() {
    if (blocked || step !== "changed") return;
    setBusy("accept");
    if (order.invoice_status === "confirm_price") setReprice(true);
    try {
      const updated = await acceptPrice(order);
      if (!active.current) return;
      setReprice(false);
      receive(updated);
      setStatus(updated.invitation.status);
    } catch {
      if (active.current) reload();
    } finally {
      setBusy(null);
    }
  }

  const formProps = {
    order, onChanged: reload, blocked, setPaying: (paying: boolean) => setBusy(paying ? "pay" : null),
  };

  return <div className="subscription-page">
    <header className="settings-head"><div><h2>{heading}</h2></div></header>
    <article className="administration-card order-card">
      <OrderSummary order={order} organization={organization} paid={paid}>
        {showPromo &&
          <OrderPromo status={promoStatus} editable={editable} saved={order.invitation.discount_saved}
            checking={busy === "check"} disabled={!!busy} check={check} clear={() => setStatus("none")} />}
      </OrderSummary>
      {step === "details" ? <InvoiceForm key={order.pricing.revision} {...formProps} back={openSubscription} />
        : step === "open" || (step === "failed" && retry)
        ? <PaymentChoice key={order.pricing.revision} {...formProps} openSubscription={openSubscription} />
        : <OrderOutcome order={order} reprice={reprice} reload={reload} openSubscription={openSubscription}
            blocked={blocked} accept={accept} retry={() => setRetry(true)} />}
    </article>
  </div>;
}
