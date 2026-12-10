import { useState, type ReactNode } from "react";
import { fmt, t } from "../../i18n";
import { SelectField, SwitchButton } from "../../shared/form-controls";
import { Button } from "../../shared/ui-controls";
import { InvoiceForm } from "./InvoiceForm";
import { startCheckout, type Order } from "./order";

import { money } from "./model";
import { nextMonthlyBoundary } from "./quote";

type Method = "yookassa" | "invoice";

// Выбор способа оплаты (кадры 08–09): карта или СБП с переходом в ЮKassa либо
// счёт для юрлиц. Ровно два варианта, как утвердил владелец.
export function PaymentChoice({ order, onChanged, openSubscription, grace }: {
  order: Order; onChanged: () => void; openSubscription: () => void;
  grace?: { secondary: ReactNode; autopayEnabled: boolean };
}) {
  const [method, setMethod] = useState<Method>("yookassa");
  const [renew, setRenew] = useState(false);
  const [invoice, setInvoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (invoice) return <InvoiceForm order={order} onChanged={onChanged}
    openSubscription={openSubscription} back={() => setInvoice(false)} />;

  async function pay() {
    setBusy(true);
    setError("");
    try {
      const { confirmation_url } = await startCheckout(order.organization_id, order.order_id, order.kind === "first" && renew);
      window.location.assign(confirmation_url);
    } catch {
      setError(t("subscription.order_failed"));
      setBusy(false);
    }
  }

  function proceed() {
    if (method === "invoice") setInvoice(true);
    else void pay();
  }

  return <section className="order-payment" aria-label={t("subscription.order_method")}>
    <SelectField label={t("subscription.order_method")} value={method}
      options={[["yookassa", t(grace ? "pilot_grace.bank_card" : "subscription.method_yookassa")], ["invoice", t("subscription.method_invoice")]]}
      onChange={(value) => { setMethod(value as Method); setRenew(false); }} />
    <p className="order-hint">{method === "invoice" ? t("subscription.order_invoice_hint")
      : grace && !grace.autopayEnabled ? t("pilot_grace.payment_card_once")
        : t(order.kind === "upgrade" ? "subscription.autopay_upgrade" : "subscription.order_card_hint")}</p>
    {method === "yookassa" && order.kind === "first" && <>
      <div className="renewal-heading"><strong>{t("subscription.autopay_title")}</strong>
        <SwitchButton checked={renew} disabled={busy} onClick={() => setRenew(!renew)}
          className="ui-switch" label={t("subscription.autopay_title")} />
      </div>
      <p className="order-hint" aria-live="polite">{renew ? t("subscription.autopay_first_hint", {
        today: fmt.fullDate(new Date().toISOString()), date: fmt.fullDate(nextMonthlyBoundary(new Date())),
        amount: money(order.monthly_price),
      }) : t("subscription.autopay_once")}</p>
    </>}
    {error && <p className="order-error" role="alert">{error}</p>}
    <div className="order-actions">
      <Button variant="primary" disabled={busy} onClick={proceed}>
        {t(method === "invoice" ? "subscription.order_pay_invoice" : grace ? "pilot_grace.pay_by_card" : "subscription.order_pay_card")}
      </Button>
      {grace ? grace.secondary : <Button variant="secondary" disabled={busy} onClick={openSubscription}>{t("subscription.order_pay_later")}</Button>}
    </div>
  </section>;
}
