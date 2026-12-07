import { useEffect, useState } from "react";
import { Modal } from "antd";
import { fmt, t } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { SelectField } from "../../shared/form-controls";
import { money, type Subscription } from "./model";
import { changeSubscription, fetchPlans, monthlyPrice, type CloudPlan } from "./management";

// Смена тарифа (кадр 21): повышение даёт доплату и заказ, понижение
// планируется со следующего периода.
export function ChangePlanDialog({ open, subscription, onClose, onUpgrade, onScheduled }: {
  open: boolean;
  subscription: Subscription;
  onClose: () => void;
  onUpgrade: (orderId: string) => void;
  onScheduled: () => void;
}) {
  const seats = subscription.seats;
  const [plans, setPlans] = useState<CloudPlan[]>([]);
  const [code, setCode] = useState(subscription.plan);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setCode(subscription.plan);
    setError("");
    fetchPlans(subscription.organization_id).then((result) => setPlans(result.items))
      .catch(() => setError(t("subscription.manage_load_failed")));
  }, [open, subscription.organization_id, subscription.plan]);

  const current = plans.find((plan) => plan.code === subscription.plan);
  const target = plans.find((plan) => plan.code === code);
  const changed = Boolean(target) && code !== subscription.plan;
  const upgrade = Boolean(current && target && monthlyPrice(target, seats) > monthlyPrice(current, seats));

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const result = await changeSubscription(subscription.organization_id, { plan: code });
      if (result.outcome === "upgrade" && result.order_id) onUpgrade(result.order_id);
      else onScheduled();
    } catch {
      setError(t("subscription.manage_failed"));
      setBusy(false);
    }
  }

  return <Modal className="subscription-dialog" open={open} onCancel={onClose} footer={null}
    title={t("subscription.change_plan")} width={520} destroyOnHidden>
    <div className="subscription-dialog-body">
      <SelectField label={t("subscription.change_plan")} value={code}
        options={plans.map((plan) => [plan.code, `${plan.name} · ${money(monthlyPrice(plan, seats))}`])}
        onChange={setCode} />
      {target && <p className="order-hint">{!changed ? t("subscription.manage_no_change")
        : upgrade ? t("subscription.manage_upgrade_hint", {
          amount: money(monthlyPrice(target, seats) - (current ? monthlyPrice(current, seats) : 0)),
        })
          : t("subscription.manage_scheduled_hint", { date: fmt.fullDate(subscription.period_end) })}</p>}
      {error && <p className="order-error" role="alert">{error}</p>}
      <div className="order-actions">
        <Button variant="primary" disabled={busy || !changed} onClick={() => void submit()}>
          {upgrade ? t("subscription.manage_submit_upgrade") : t("subscription.manage_submit_schedule")}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onClose}>{t("subscription.close")}</Button>
      </div>
    </div>
  </Modal>;
}
