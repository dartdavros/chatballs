import { useEffect, useState } from "react";
import { Modal } from "antd";
import { fmt, t, tn } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { SelectField } from "../../shared/form-controls";
import { money, seatsLabel, type Subscription } from "./model";
import { changeSubscription, fetchPlans, incomingFor, monthlyPrice, type CloudPlan } from "./management";
import { dueNow, historyFrom, periodicContacts, remainingShare } from "./quote";

// Смена тарифа (кадр 21): повышение даёт доплату сейчас, понижение планируется
// на следующий период. Дата продления и доступ к переписке видны до подтверждения.
export function ChangePlanDialog({ open, subscription, openCancellation, onClose, onUpgrade, onScheduled, onPortalDowngrade }: {
  open: boolean;
  subscription: Subscription;
  /** Переход на бесплатный «Пилот» — экран отмены (кадр 21). */
  openCancellation: () => void;
  onClose: () => void;
  onUpgrade: (orderId: string) => void;
  onScheduled: () => void;
  onPortalDowngrade?: () => void;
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
  const first = subscription.plan === "pilot";
  const share = first ? 1 : remainingShare(subscription.period_start, subscription.period_end, new Date());
  const targetMonthly = target ? monthlyPrice(target, seats) : 0;
  const topUp = current && target ? dueNow(monthlyPrice(current, seats), targetMonthly, share) : 0;
  const targetContacts = target ? incomingFor(target, seats) : 0;
  const periodConversations = current && target
    ? first ? targetContacts : periodicContacts(incomingFor(current, seats), targetContacts, share, subscription.incoming_volume ?? undefined) : 0;
  const history = target ? historyFrom(subscription.period_end, target.history_months) : null;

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
      <p className="plan-change-current">{t("subscription.plan_current", {
        plan: subscription.plan_name, seats: seatsLabel(seats), amount: money(subscription.monthly_price),
      })}</p>
      <SelectField label={t("subscription.change_plan")} value={code}
        options={plans.map((plan) => [plan.code, `${plan.name} · ${money(monthlyPrice(plan, seats))}`])}
        onChange={(plan) => {
          if (plan === "base" && subscription.plan === "team" && onPortalDowngrade) onPortalDowngrade();
          else setCode(plan);
        }} />
      {target && changed && <>
        <header className="order-summary plan-change-summary">
          <div className="order-price-line">
            <div>
              <h2>{t("subscription.plan_heading", { plan: target.name })}</h2>
              <p>{t("subscription.plan_summary_seats", {
                seats: seatsLabel(seats), price: money(target.seat_price),
              })}</p>
            </div>
            <div className="order-total"><strong>{money(targetMonthly)}</strong>
              <span>{t("subscription.plan_summary_total")}</span></div>
          </div>
        </header>
        <dl className="billing-period plan-change-facts">
          <div>
            <dt>{upgrade ? t("subscription.plan_due_now") : t("subscription.plan_due_none")}</dt>
            <dd><strong>{money(upgrade ? topUp : 0)}</strong>
              <small>{first ? t("subscription.plan_summary_total") : upgrade ? t("subscription.plan_due_now_note")
                : t("subscription.plan_due_none_note")}</small></dd>
          </div>
          <div>
            <dt>{upgrade ? t("subscription.plan_date_paid") : t("subscription.plan_date_scheduled")}</dt>
            <dd>{upgrade ? t("subscription.plan_date_paid_value")
              : <time dateTime={subscription.period_end}>{fmt.fullDate(subscription.period_end)}</time>}
              <small>{first ? t("subscription.plan_date_paid_value") : upgrade
                ? t("subscription.plan_date_paid_note", { date: fmt.fullDate(subscription.period_end) })
                : t("subscription.plan_date_scheduled_note", {
                  plan: subscription.plan_name, seats: seatsLabel(seats),
                })}</small></dd>
          </div>
          {target.incoming_basis === "seat" && (upgrade
            ? <div>
              <dt>{t("subscription.plan_volume_title")}</dt>
              <dd>{t("subscription.plan_volume_period", { count: fmt.number(periodConversations) })}
                <small>{t("subscription.plan_volume_month", { count: fmt.number(targetContacts) })}</small></dd>
            </div>
            : <div>
              <dt>{t("subscription.plan_volume_next")}</dt>
              <dd>{fmt.number(targetContacts)}<small>{t("subscription.plan_volume_next_note")}</small></dd>
            </div>)}
          <div>
            <dt>{t("subscription.history_term_title")}</dt>
            <dd>{t("subscription.history_months", { months: tn("plural.months", target.history_months) })}
              {history && <small>{t("subscription.history_from", { date: fmt.fullDate(history) })}</small>}</dd>
          </div>
        </dl>
      </>}
      {target && !changed && <p className="order-hint">{t("subscription.manage_no_change")}</p>}
      {error && <p className="order-error" role="alert">{error}</p>}
      <div className="order-actions">
        <Button variant="primary" disabled={busy || !changed || !target} onClick={() => void submit()}>
          {upgrade ? t("subscription.manage_submit_upgrade") : t("subscription.manage_submit_schedule")}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onClose}>{t("subscription.plan_keep_plan")}</Button>
      </div>
      <p className="plan-change-pilot">
        <button type="button" className="link" onClick={openCancellation}>{t("subscription.plan_pilot_link")}</button>
      </p>
    </div>
  </Modal>;
}
