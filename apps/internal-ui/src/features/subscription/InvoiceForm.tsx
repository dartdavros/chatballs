import { useState } from "react";
import { t } from "../../i18n";
import { FormField, SelectField } from "../../shared/form-controls";
import { Button } from "../../shared/ui-controls";
import { createInvoice, invoicePdfUrl, type InvoiceBuyer, type Order } from "./order";

type Kind = InvoiceBuyer["kind"];

// Счёт для юрлиц (кадры 24–25, 06-invoice): реквизиты владелец может передать
// бухгалтеру. Счёт выставляет закрытый модуль через Точку; клиент только
// запрашивает его и скачивает PDF.
export function InvoiceForm({ order, onChanged, openSubscription, back }: {
  order: Order; onChanged: () => void; openSubscription: () => void; back: () => void;
}) {
  const [kind, setKind] = useState<Kind>("legal");
  const [name, setName] = useState("");
  const [inn, setInn] = useState("");
  const [kpp, setKpp] = useState("");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ id: string; number: string } | null>(null);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const result = await createInvoice(order.organization_id, order.order_id, {
        kind, name, inn, kpp: kind === "entrepreneur" ? "" : kpp, address,
      });
      setCreated({ id: result.invoice_id, number: result.number });
      onChanged();
    } catch {
      setError(t("subscription.invoice_error"));
      setBusy(false);
    }
  }

  if (created) {
    return <section className="order-payment" aria-label={t("subscription.invoice_ready")}>
      <p className="order-invoice-number">{t("subscription.invoice_number", { number: created.number })}</p>
      <div className="order-actions">
        <a className="secondary-button order-download" href={invoicePdfUrl(order.organization_id, order.order_id, created.id)}>
          {t("subscription.invoice_download")}
        </a>
        <Button variant="secondary" onClick={openSubscription}>{t("subscription.order_to_subscription")}</Button>
      </div>
    </section>;
  }

  const ready = Boolean(name.trim() && /^\d{10}$|^\d{12}$/.test(inn));

  return <section className="order-payment" aria-label={t("subscription.order_pay_invoice")}>
    <SelectField label={t("subscription.invoice_kind")} value={kind}
      options={[["legal", t("subscription.invoice_kind_legal")], ["entrepreneur", t("subscription.invoice_kind_ip")]]}
      onChange={(value) => {
        setKind(value as Kind);
        if (value === "entrepreneur") setKpp("");
      }} />
    <div className="order-fields">
      <FormField label={t("subscription.invoice_name")} value={name} onChange={setName} wide />
      <FormField label={t("subscription.invoice_inn")} value={inn} onChange={setInn} mono />
      {kind === "legal" && <FormField label={t("subscription.invoice_kpp")} value={kpp} onChange={setKpp} mono />}
      <FormField label={t("subscription.invoice_address")} value={address} onChange={setAddress} wide />
    </div>
    {error && <p className="order-error" role="alert">{error}</p>}
    <div className="order-actions">
      <Button variant="primary" disabled={busy || !ready} onClick={() => void submit()}>{t("subscription.invoice_prepare")}</Button>
      <Button variant="secondary" disabled={busy} onClick={back}>{t("subscription.invoice_back")}</Button>
    </div>
  </section>;
}
