import { useEffect, useState } from "react";
import { Modal } from "antd";
import { fmt, t, tn } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { SelectField } from "../../shared/form-controls";
import { SeatCountField, seatCount } from "./SeatCountField";
import { ChangeAmounts } from "./ChangeAmounts";
import { money, seatsLabel, type Subscription } from "./model";
import { changeSubscription, fetchPlans, type CloudPlan } from "./management";
import { useChangeQuote } from "./useChangeQuote";
import { PriceChange } from "./PriceChange";
import { QuotePending } from "./QuotePending";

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
  const first = subscription.plan === "pilot";
  const [count, setCount] = useState(String(seats));
  const selected = first ? seatCount(count) : seats;
  const [plans, setPlans] = useState<CloudPlan[]>([]);
  const [code, setCode] = useState(subscription.plan);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setCount(String(seats));
    setCode(subscription.plan);
    setBusy(false);
    setError("");
    let active = true;
    fetchPlans(subscription.organization_id).then(result => {
      if (!active) return;
      setPlans(result.items);
      if (first) setCode(result.items.find(plan => plan.code === "team")?.code ?? result.items[0]?.code ?? subscription.plan);
    }).catch(() => { if (active) setError(t("subscription.manage_load_failed")); });
    return () => { active = false; };
  }, [open, subscription.organization_id, subscription.plan, seats, first]);

  const target = plans.find(plan => plan.code === code);
  const changed = Boolean(target) && code !== subscription.plan;
  const preview = useChangeQuote(subscription.organization_id,
    open && changed && selected ? new URLSearchParams({plan: code, ...(first ? {seats: String(selected)} : {})}) : undefined, first);
  const quote = preview.quote;
  const upgrade = quote?.outcome === "upgrade";

  async function submit() {
    if (!quote || preview.comparison || busy || selected == null) return;
    setBusy(true);
    setError("");
    try {
      const result = await changeSubscription(subscription.organization_id, {
        plan: code, quote_revision: quote.revision, ...(first ? { seats: selected } : {}),
      });
      if (result.outcome === "upgrade" && result.order_id) onUpgrade(result.order_id);
      else onScheduled();
    } catch (error) {
      setError(t("subscription.manage_failed"));
      preview.refresh(error);
      setBusy(false);
    }
  }

  return <Modal className="subscription-dialog" open={open} onCancel={onClose} footer={null}
    title={t("subscription.change_plan")} width={520} destroyOnHidden>
    <div className="subscription-dialog-body">
      <header className="seats-current">{t("subscription.quote_plan", {
        plan: subscription.plan_name, seats: seatsLabel(seats),
      })}</header>
      <SelectField label={t("subscription.change_plan")} value={code}
        options={plans.filter(plan => plan.code !== "pilot").map(plan => [plan.code, plan.name])}
        onChange={(plan) => {
          if (plan === "base" && subscription.plan === "team" && onPortalDowngrade) onPortalDowngrade();
          else setCode(plan);
        }} />
      {first && <SeatCountField value={count} onChange={setCount} error={selected ? undefined : t("subscription.seats_invalid")} />}
      {target && changed && selected && !quote && <QuotePending failed={preview.failed} />}
      {target && changed && quote && upgrade && <ChangeAmounts quote={quote} plan={target.name} first={first} />}
      {target && changed && quote && !upgrade && <>
        <header className="order-summary plan-change-summary">
          <div className="order-price-line">
            <div>
              <h2>{t("subscription.plan_heading", { plan: target.name })}</h2>
              <p>{t("subscription.plan_summary_seats", {
                seats: seatsLabel(quote.seats), price: money(quote.seat_price),
              })}</p>
            </div>
            <div className="order-total"><strong>{money(quote.next_payment?.pricing.due_rub ?? quote.monthly_price)}</strong>
              <span>{t("subscription.plan_summary_total")}</span></div>
          </div>
        </header>
        <dl className="billing-period plan-change-facts">
          <div>
            <dt>{t("subscription.plan_due_none")}</dt>
            <dd><strong>{money(quote.due_now)}</strong><small>{t("subscription.plan_due_none_note")}</small></dd>
          </div>
          <div>
            <dt>{t("subscription.plan_date_scheduled")}</dt>
            <dd><time dateTime={subscription.period_end}>{fmt.fullDate(subscription.period_end)}</time>
              <small>{t("subscription.plan_date_scheduled_note", {
                plan: subscription.plan_name, seats: seatsLabel(seats),
              })}</small></dd>
          </div>
          {quote.incoming_basis === "seat" && <div>
            <dt>{t("subscription.plan_volume_next")}</dt>
            <dd>{fmt.number(quote.monthly_contacts)}<small>{t("subscription.plan_volume_next_note")}</small></dd>
          </div>}
          <div>
            <dt>{t("subscription.history_term_title")}</dt>
            <dd>{t("subscription.history_months", { months: tn("plural.months", quote.history_months) })}
              <small>{t("subscription.history_from", { date: fmt.fullDate(quote.history_from) })}</small></dd>
          </div>
        </dl>
      </>}
      {target && !changed && <p className="order-hint">{t("subscription.manage_no_change")}</p>}
      {preview.comparison && <PriceChange {...preview.comparison} blocked={busy} later={onClose}
        accept={() => { preview.comparison?.accept(); setError(""); }} />}
      {error && !preview.comparison && <p className="order-error" role="alert">{error}</p>}
      {!preview.comparison && <div className="order-actions">
        <Button variant="primary" disabled={busy || !changed || !target || !quote} onClick={() => void submit()}>
          {t(first ? "subscription.order_pay_card" : upgrade ? "subscription.quote_pay" : "subscription.manage_submit_schedule")}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onClose}>{t(upgrade ? "common.cancel" : "subscription.plan_keep_plan")}</Button>
      </div>}
      {!first && <p className="plan-change-pilot">
        <button type="button" className="link" onClick={openCancellation}>{t("subscription.plan_pilot_link")}</button>
      </p>}
    </div>
  </Modal>;
}
