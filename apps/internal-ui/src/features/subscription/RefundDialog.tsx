import { useEffect, useState } from "react";
import { Modal } from "antd";
import { t } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { FormField, TextAreaField } from "../../shared/form-controls";
import type { Subscription, SubscriptionPayment } from "./model";
import { requestRefund } from "./management";

// Запрос возврата по конкретной оплате (кадры 17–19). Решение принимает
// команда Chatballs; до решения доступ по подписке сохраняется.
export function RefundDialog({ open, subscription, payment, onClose, onChanged }: {
  open: boolean;
  subscription: Subscription;
  payment: SubscriptionPayment | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open && payment) {
      setAmount(String(payment.amount));
      setReason("");
      setError("");
    }
  }, [open, payment]);

  const value = Number(amount);
  const valid = Number.isSafeInteger(value) && value >= 1 && value <= (payment?.amount ?? 0) && reason.trim().length > 0;

  async function submit() {
    if (!payment) return;
    setBusy(true);
    setError("");
    try {
      await requestRefund(subscription.organization_id, payment.id, value, reason.trim());
      onChanged();
    } catch {
      setError(t("subscription.refund_failed"));
      setBusy(false);
    }
  }

  return <Modal className="subscription-dialog" open={open} onCancel={onClose} footer={null}
    title={t("subscription.refund_title")} width={520} destroyOnHidden>
    <div className="subscription-dialog-body">
      <p className="order-hint">{t("subscription.refund_hint")}</p>
      <FormField label={t("subscription.refund_amount")} value={amount} onChange={setAmount} type="number" />
      <TextAreaField label={t("subscription.refund_reason")} value={reason} onChange={setReason} />
      {error && <p className="order-error" role="alert">{error}</p>}
      <div className="order-actions">
        <Button variant="primary" disabled={busy || !valid} onClick={() => void submit()}>{t("subscription.refund_submit")}</Button>
        <Button variant="secondary" disabled={busy} onClick={onClose}>{t("subscription.close")}</Button>
      </div>
    </div>
  </Modal>;
}
