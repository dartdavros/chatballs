import { useState } from "react";
import { t } from "../../i18n";
import { SelectField } from "../../shared/form-controls";
import { Button } from "../../shared/ui-controls";
import { InvoiceForm } from "./InvoiceForm";
import { startCheckout, type Order } from "./order";

type Method = "yookassa" | "invoice";

// Выбор способа оплаты (кадры 08–09): карта или СБП с переходом в ЮKassa либо
// счёт для юрлиц. Ровно два варианта, как утвердил владелец.
export function PaymentChoice({ order, onChanged, openSubscription }: {
  order: Order; onChanged: () => void; openSubscription: () => void;
}) {
  const [method, setMethod] = useState<Method>("yookassa");
  const [invoice, setInvoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (invoice) return <InvoiceForm order={order} onChanged={onChanged}
    openSubscription={openSubscription} back={() => setInvoice(false)} />;

  async function pay() {
    setBusy(true);
    setError("");
    try {
      const { confirmation_url } = await startCheckout(order.organization_id, order.order_id);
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
      options={[["yookassa", t("subscription.method_yookassa")], ["invoice", t("subscription.method_invoice")]]}
      onChange={(value) => setMethod(value as Method)} />
    <p className="order-hint">{method === "invoice" ? t("subscription.order_invoice_hint") : t("subscription.order_card_hint")}</p>
    {error && <p className="order-error" role="alert">{error}</p>}
    <div className="order-actions">
      <Button variant="primary" disabled={busy} onClick={proceed}>
        {method === "invoice" ? t("subscription.order_pay_invoice") : t("subscription.order_pay_card")}
      </Button>
      <Button variant="secondary" disabled={busy} onClick={openSubscription}>{t("subscription.order_pay_later")}</Button>
    </div>
  </section>;
}
