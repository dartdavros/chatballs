import { useEffect, useState } from "react";
import { Modal } from "antd";
import { fmt, t } from "../../i18n";
import { SwitchButton } from "../../shared/form-controls";
import { Button } from "../../shared/ui-controls";
import { StatusPill } from "../../shared/ui";
import { cancelSubscription, setAutopay, withdrawCancel } from "./management";
import { chargeDate, money, nextTerms, type Subscription } from "./model";
import { shortBillingDate } from "./pricing";

export function RenewalDialog({ open, subscription, onClose, onChanged }: {
  open: boolean; subscription: Subscription; onClose: () => void; onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const autopay = subscription.autopay;
  const [renew, setRenew] = useState(!!autopay?.enabled);
  const charge = chargeDate(subscription);
  const date = charge ?? subscription.next_payment?.at ?? subscription.period_end;
  const canChange = Boolean(autopay?.card_saved || autopay?.enabled);
  const previewCharge = renew && (charge || !autopay?.enabled);

  useEffect(() => {
    setRenew(!!autopay?.enabled);
    setError("");
  }, [open, autopay?.enabled]);

  async function run(action: () => Promise<unknown>) {
    if (busy) return;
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
        <div className="renewal-heading"><strong>{t("subscription.autopay_title")}</strong>
          <SwitchButton checked={renew} disabled={busy || !canChange} onClick={() => setRenew(!renew)}
            className="ui-switch" label={t("subscription.autopay_title")} />
        </div>
        <p className="order-hint">{t("subscription.renewal_summary", {
          label: t(previewCharge ? "subscription.next_charge" : "subscription.renewal_price"),
          date: shortBillingDate(date), amount: money(nextTerms(subscription).price),
        })}</p>
        <p className="order-hint">{t("subscription.renewal_cancel_hint", { date: fmt.fullDate(subscription.period_end) })}</p>
      </>}
      {error && <p className="order-error" role="alert">{error}</p>}
      <div className="order-actions">
        {subscription.cancel_scheduled
          ? <Button variant="primary" disabled={busy} onClick={() => void run(() => withdrawCancel(subscription.organization_id))}>
            {t("subscription.renewal_withdraw_action")}
          </Button>
          : <>
            <Button variant="primary" disabled={busy || !canChange || renew === !!autopay?.enabled}
              onClick={() => void run(() => setAutopay(subscription.organization_id, renew))}>{t("common.save")}</Button>
            <Button variant="secondary" disabled={busy} onClick={() => void run(() => cancelSubscription(subscription.organization_id))}>
              {t("subscription.renewal_cancel_action")}
            </Button>
          </>}
        <Button variant="secondary" disabled={busy} onClick={onClose}>{t("common.cancel")}</Button>
      </div>
    </div>
  </Modal>;
}
