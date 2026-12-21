import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError } from "../../api/client";
import { t } from "../../i18n";
import { SelectField, SwitchButton } from "../../shared/form-controls";
import { Button } from "../../shared/ui-controls";
import { InvoiceForm } from "./InvoiceForm";
import { startCheckout, type Order } from "./order";
import { shortBillingDate } from "./pricing";
import { money } from "./model";

type Method = "yookassa" | "invoice";

// Выбор способа оплаты (кадры 08–09): карта или СБП с переходом в ЮKassa либо
// счёт для юрлиц. Ровно два варианта, как утвердил владелец.
export function PaymentChoice({ order, onChanged, openSubscription, grace, blocked, setPaying }: {
  order: Order; onChanged: () => void; openSubscription: () => void;
  blocked?: boolean; setPaying?: (paying: boolean) => void;
  grace?: { secondary: ReactNode; autopayEnabled: boolean };
}) {
  const [method, setMethod] = useState<Method>(order.invoices.length ? "invoice" : "yookassa");
  const [renew, setRenew] = useState(false);
  const [invoice, setInvoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const next = order.next_payment;
  const locked = busy || blocked;
  if (invoice) return <InvoiceForm order={order} onChanged={onChanged}
    blocked={blocked} setPaying={setPaying} back={() => setInvoice(false)} />;

  async function pay() {
    if (locked) return;
    setBusy(true);
    setPaying?.(true);
    setError("");
    try {
      const { confirmation_url } = await startCheckout(order, order.kind === "first" && renew);
      if (active.current) window.location.assign(confirmation_url);
    } catch (error) {
      if (!active.current) return;
      if (!(error instanceof ApiError) || error.status !== 400) { onChanged(); return; }
      setPaying?.(false);
      setError(t("subscription.order_failed"));
      setBusy(false);
    }
  }

  function proceed() {
    if (locked) return;
    if (method === "invoice") setInvoice(true);
    else void pay();
  }

  return <section className="order-payment" aria-label={t("subscription.order_method")}>
    <SelectField label={t("subscription.order_method")} value={method}
      options={[["yookassa", t(grace ? "pilot_grace.bank_card" : "subscription.method_yookassa")], ["invoice", t("subscription.method_invoice")]]}
      onChange={(value) => { if (locked) return; setMethod(value as Method); setRenew(false); }} />
    <p className="order-hint">{method === "invoice" ? t("subscription.order_invoice_hint")
      : grace && !grace.autopayEnabled ? t("pilot_grace.payment_card_once")
        : t(order.kind === "upgrade" ? "subscription.autopay_upgrade" : "subscription.order_card_hint")}</p>
    {method === "yookassa" && order.kind === "first" && next && <>
      <div className="renewal-heading"><strong>{t("subscription.autopay_title")}</strong>
        <SwitchButton checked={renew} disabled={!!locked} onClick={() => setRenew(!renew)}
          className="ui-switch" label={t("subscription.autopay_title")} />
      </div>
      <p className="order-hint" aria-live="polite">{renew ? t("subscription.renewal_summary", {
        label: t("subscription.next_charge"),
        date: next.at ? shortBillingDate(next.at) : t("subscription.period_after_payment"),
        amount: money(next.pricing.due_rub),
      }) : t("subscription.autopay_once")}</p>
    </>}
    {error && <p className="order-error" role="alert">{error}</p>}
    <div className="order-actions">
      <Button variant="primary" disabled={locked} onClick={proceed}>
        {t(method === "invoice" ? "subscription.order_pay_invoice" : grace ? "pilot_grace.pay_by_card" : "subscription.order_pay_card")}
      </Button>
      {grace ? grace.secondary : <Button variant="secondary" disabled={busy} onClick={openSubscription}>{t(order.kind === "first" ? "subscription.order_pay_later" : "subscription.order_to_subscription")}</Button>}
    </div>
  </section>;
}
