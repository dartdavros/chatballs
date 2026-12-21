import { useRef, useState } from "react";
import { ApiError } from "../../api/client";
import { t } from "../../i18n";
import { FormField, SelectField } from "../../shared/form-controls";
import { Button } from "../../shared/ui-controls";
import { createInvoice, type InvoiceBuyer, type Order } from "./order";

type Kind = InvoiceBuyer["kind"];

// Счёт для юрлиц (кадры 24–25, 06-invoice): реквизиты владелец может передать
// бухгалтеру. Счёт выставляет закрытый модуль через Точку; клиент только
// запрашивает его и скачивает PDF.
export function InvoiceForm({ order, onChanged, blocked, setPaying, back }: {
  order: Order; onChanged: () => void; blocked?: boolean; setPaying?: (paying: boolean) => void; back: () => void;
}) {
  const [kind, setKind] = useState<Kind>("legal");
  const [name, setName] = useState("");
  const [inn, setInn] = useState("");
  const [kpp, setKpp] = useState("");
  const [address, setAddress] = useState("");
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const ready = Boolean(name.trim() && (kind === "legal" ? /^\d{10}$/.test(inn) && (!kpp || /^\d{9}$/.test(kpp)) : /^\d{12}$/.test(inn)));

  async function submit() {
    if (!ready || submitting.current || blocked) return;
    submitting.current = true;
    setBusy(true);
    setPaying?.(true);
    setError("");
    try {
      await createInvoice(order, {
        kind, name: name.trim(), inn, kpp: kind === "entrepreneur" ? "" : kpp, address,
      });
      onChanged();
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 400) { onChanged(); return; }
      submitting.current = false;
      setError(t("subscription.invoice_error"));
      setPaying?.(false);
      setBusy(false);
    }
  }

  return <section className="order-payment" aria-label={t("subscription.order_pay_invoice")}>
    <SelectField label={t("subscription.invoice_kind")} value={kind}
      options={[["legal", t("subscription.invoice_kind_legal")], ["entrepreneur", t("subscription.invoice_kind_ip")]]}
      onChange={(value) => {
        setKind(value as Kind);
        if (value === "entrepreneur") setKpp("");
      }} />
    <div className="order-fields">
      <FormField label={t("subscription.invoice_name")} value={name} onChange={setName} wide />
      <FormField label={t("subscription.invoice_inn")} value={inn} onChange={value => setInn(value.replace(/\D/g, ""))} mono />
      {kind === "legal" && <FormField label={t("subscription.invoice_kpp")} value={kpp} onChange={value => setKpp(value.replace(/\D/g, ""))} mono />}
      <FormField label={t("subscription.invoice_address")} value={address} onChange={setAddress} wide />
    </div>
    {error && <p className="order-error" role="alert">{error}</p>}
    <div className="order-actions">
      <Button variant="primary" disabled={busy || blocked || !ready} onClick={() => void submit()}>{t("subscription.invoice_prepare")}</Button>
      <Button variant="secondary" disabled={busy} onClick={back}>{t("subscription.invoice_back")}</Button>
    </div>
  </section>;
}
