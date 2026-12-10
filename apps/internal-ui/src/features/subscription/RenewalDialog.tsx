import { useState } from "react";
import { Modal } from "antd";
import { fmt, t } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { StatusPill } from "../../shared/ui";
import { cancelSubscription, setAutopay, withdrawCancel } from "./management";
import type { Subscription } from "./model";

// Продление и отмена (кадры 14–16): отключение автопродления здесь не
// отдельный переключатель — карта не подключена, поэтому доступны отмена
// подписки и её отзыв до границы периода.
export function RenewalDialog({ open, subscription, onClose, onChanged }: {
  open: boolean; subscription: Subscription; onClose: () => void; onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      onChanged();
    } catch {
      setError(t("subscription.manage_failed"));
    } finally {
      setBusy(false);
    }
  }

  return <Modal className="subscription-dialog" open={open} onCancel={onClose} footer={null}
    title={t("subscription.renewal")} width={520} destroyOnHidden>
    <div className="subscription-dialog-body">
      {subscription.cancel_scheduled ? <>
        <StatusPill status="pending" label={t("subscription.renewal_cancelled")} />
        <p className="order-hint">{t("subscription.renewal_withdraw_hint", { date: fmt.fullDate(subscription.period_end) })}</p>
      </> : <>
        <StatusPill status="healthy" label={t("subscription.renewal_active")} />
        <p className="order-hint">{t("subscription.renewal_cancel_hint", { date: fmt.fullDate(subscription.period_end) })}</p>
      </>}
      {subscription.autopay?.enabled && <Button variant="secondary" disabled={busy}
        onClick={() => void run(() => setAutopay(subscription.organization_id, false))}>
        {t("subscription.autopay_disable")}</Button>}
      {error && <p className="order-error" role="alert">{error}</p>}
      <div className="order-actions">
        {subscription.cancel_scheduled
          ? <Button variant="primary" disabled={busy} onClick={() => void run(() => withdrawCancel(subscription.organization_id))}>
            {t("subscription.renewal_withdraw_action")}
          </Button>
          : <Button variant="primary" disabled={busy} onClick={() => void run(() => cancelSubscription(subscription.organization_id))}>
            {t("subscription.renewal_cancel_action")}
          </Button>}
        <Button variant="secondary" disabled={busy} onClick={onClose}>{t("subscription.close")}</Button>
      </div>
    </div>
  </Modal>;
}
