import { useEffect, useState } from "react";
import { Modal } from "antd";
import { fmt, t } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { FormField } from "../../shared/form-controls";
import type { SeatOccupant } from "../../types";
import { keptIds, toggleSeat } from "./keptSeats";
import { changeSubscription, withdrawChange, type CloudPlan } from "./management";
import { money, seatsLabel, type Subscription } from "./model";
import { SeatQuote } from "./SeatQuote";
import { SeatSelection } from "./SeatSelection";
import { SeatsScheduledResult } from "./SeatsScheduledResult";

// Панель «Количество операторских мест» (кадр 22): увеличение — доплата сейчас,
// уменьшение планируется со следующего периода с выбором сохраняемых мест.
export function ChangeSeatsDialog({ open, subscription, plan, occupants, onClose, onUpgrade, onScheduled }: {
  open: boolean;
  subscription: Subscription;
  plan: CloudPlan | null;
  /** Кто занимает место; null — список ещё не получен. */
  occupants: SeatOccupant[] | null;
  onClose: () => void;
  onUpgrade: (orderId: string) => void;
  onScheduled: () => void;
}) {
  const [value, setValue] = useState(String(subscription.seats));
  const [chosen, setChosen] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const scheduled = subscription.pending_plan !== null || subscription.pending_seats !== null;
  useEffect(() => {
    if (!open) return;
    setValue(String(subscription.seats));
    setChosen(subscription.pending_memberships ?? (occupants ?? []).map((occupant) => occupant.membership_id));
    setResult(false);
    setConfirm(false);
    setError("");
  }, [open, subscription.seats, subscription.pending_memberships, occupants]);

  const seats = Number(value);
  const valid = Number.isSafeInteger(seats) && seats >= 1;
  const changed = valid && seats !== subscription.seats;
  const increase = valid && seats > subscription.seats;
  const decrease = valid && seats < subscription.seats;
  const kept = keptIds(occupants ?? [], chosen);
  const tooMany = decrease && kept.length > seats;
  const unknownPeople = decrease && occupants === null;

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const outcome = await changeSubscription(subscription.organization_id,
        decrease ? { seats, memberships: kept } : { seats });
      if (outcome.outcome === "upgrade" && outcome.order_id) onUpgrade(outcome.order_id);
      else { setResult(true); onScheduled(); }
    } catch {
      setError(t("subscription.manage_failed"));
    }
    setBusy(false);
  }

  async function withdraw() {
    setBusy(true);
    setError("");
    try {
      await withdrawChange(subscription.organization_id);
      setConfirm(false);
      setValue(String(subscription.seats));
      onScheduled();
    } catch {
      setError(t("subscription.manage_failed"));
    }
    setBusy(false);
  }

  return <Modal className="subscription-dialog" open={open} onCancel={onClose} footer={null}
    title={t("subscription.change_seats")} width={560} destroyOnHidden>
    <div className="subscription-dialog-body">
      {result && <SeatsScheduledResult subscription={subscription} occupants={occupants} />}
      {!result && <>
        <header className="seats-current">
          <h3>{t("subscription.plan_heading", { plan: subscription.plan_name })}</h3>
          <p>{plan && t("subscription.seats_current", {
            seats: seatsLabel(subscription.seats), price: money(plan.seat_price),
          })}</p>
        </header>
        <div className="seats-help-row">
          <FormField label={t("subscription.seats_label")} value={value} onChange={setValue} type="number" />
          <button type="button" className="ui-icon-button is-bare management-help"
            aria-label={t("subscription.seats_panel_help_label")} data-tip={t("subscription.seats_panel_help")}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
              <path d="M12 17h.01" />
            </svg>
          </button>
        </div>
        <p className="seats-note">{t("subscription.seats_note")}</p>
        {scheduled && <p className="seats-scheduled-note" role="note">
          {t("subscription.seats_scheduled_note", {
            date: fmt.fullDate(subscription.period_end),
            seats: seatsLabel(subscription.pending_seats ?? subscription.seats),
          })}</p>}
        {valid && changed && plan && <SeatQuote subscription={subscription} plan={plan} seats={seats} />}
        {!valid && <p className="order-error" role="alert">{t("subscription.seats_invalid")}</p>}
        {decrease && occupants !== null && <SeatSelection occupants={occupants} seats={seats} chosen={kept}
          effectiveOn={subscription.period_end}
          onToggle={(membershipId) => setChosen((current) => toggleSeat(occupants, seats, current, membershipId))} />}
        {tooMany && <p className="order-error" role="alert">
          {t("subscription.seats_keep_too_many", { seats: fmt.number(seats), chosen: fmt.number(kept.length) })}</p>}
        {unknownPeople && <p className="order-error" role="alert">{t("subscription.seats_people_failed")}</p>}
      </>}
      {confirm && <section className="management-confirm" aria-labelledby="seats-withdraw-heading">
        <h3 id="seats-withdraw-heading">{t("subscription.scheduled_withdraw_confirm")}</h3>
        <p>{t("subscription.scheduled_withdraw_keep", {
          plan: subscription.plan_name, seats: seatsLabel(subscription.seats),
          amount: money(subscription.monthly_price),
        })}</p>
        <div className="order-actions">
          <Button variant="primary" disabled={busy} onClick={() => void withdraw()}>
            {t("subscription.scheduled_withdraw_yes")}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => setConfirm(false)}>
            {t("subscription.scheduled_withdraw_no")}
          </Button>
        </div>
      </section>}
      {error && <p className="order-error" role="alert">{error}</p>}
      {!confirm && <footer className="seats-footer">
        <p className="seats-action-note">{increase ? t("subscription.seats_action_note_add")
          : decrease ? t("subscription.seats_action_note_cut") : t("subscription.seats_action_note_none")}</p>
        <div className="order-actions">
          {result
            ? <>
              <Button variant="primary" onClick={onClose}>{t("subscription.seats_result_back")}</Button>
              <Button variant="secondary" disabled={busy} onClick={() => setResult(false)}>
                {t("subscription.seats_result_edit")}
              </Button>
            </>
            : <Button variant="primary" disabled={busy || !changed || tooMany || unknownPeople}
              onClick={() => void submit()}>
              {increase ? t("subscription.manage_submit_upgrade") : t("subscription.manage_submit_schedule")}
            </Button>}
          {!result && <Button variant="secondary" disabled={busy} onClick={onClose}>
            {t("subscription.seats_keep_nothing")}
          </Button>}
          {scheduled && <Button variant="secondary" disabled={busy} onClick={() => setConfirm(true)}>
            {t("subscription.scheduled_withdraw")}
          </Button>}
        </div>
      </footer>}
    </div>
  </Modal>;
}
