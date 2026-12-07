import { useEffect, useState } from "react";
import { Modal } from "antd";
import { fmt, t } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { FormField } from "../../shared/form-controls";
import type { SeatOccupant } from "../../types";
import { money, type Subscription } from "./model";
import { changeSubscription, monthlyPrice, type CloudPlan } from "./management";
import { keptIds, toggleSeat } from "./keptSeats";
import { SeatSelection } from "./SeatSelection";

// Изменение числа оплаченных мест (кадр 22): увеличение — доплата, уменьшение
// планируется со следующего периода с выбором сохраняемых мест.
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

  useEffect(() => {
    if (open) {
      setValue(String(subscription.seats));
      setChosen(subscription.pending_memberships ?? (occupants ?? []).map((occupant) => occupant.membership_id));
      setError("");
    }
  }, [open, subscription.seats, subscription.pending_memberships, occupants]);

  const seats = Number(value);
  const valid = Number.isSafeInteger(seats) && seats >= 1;
  const changed = valid && seats !== subscription.seats;
  const increase = valid && seats > subscription.seats;
  const decrease = valid && seats < subscription.seats;
  const kept = keptIds(occupants ?? [], chosen);
  const price = plan ? monthlyPrice(plan, seats) : null;
  const tooMany = decrease && kept.length > seats;
  const unknownPeople = decrease && occupants === null;

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const result = await changeSubscription(subscription.organization_id,
        decrease ? { seats, memberships: kept } : { seats });
      if (result.outcome === "upgrade" && result.order_id) onUpgrade(result.order_id);
      else onScheduled();
    } catch {
      setError(t("subscription.manage_failed"));
      setBusy(false);
    }
  }

  return <Modal className="subscription-dialog" open={open} onCancel={onClose} footer={null}
    title={t("subscription.change_seats")} width={520} destroyOnHidden>
    <div className="subscription-dialog-body">
      <FormField label={t("subscription.seats_label")} value={value} onChange={setValue} type="number" />
      {!valid ? <p className="order-error" role="alert">{t("subscription.seats_invalid")}</p>
        : price !== null && <p className="order-hint">{changed
          ? increase ? t("subscription.manage_upgrade_hint", { amount: money(price - (plan ? monthlyPrice(plan, subscription.seats) : 0)) })
            : t("subscription.manage_scheduled_hint", { date: fmt.fullDate(subscription.period_end) })
          : t("subscription.manage_no_change")}</p>}
      {decrease && occupants !== null && <SeatSelection occupants={occupants} seats={seats} chosen={kept}
        effectiveOn={subscription.period_end}
        onToggle={(membershipId) => setChosen((current) => toggleSeat(occupants, seats, current, membershipId))} />}
      {tooMany && <p className="order-error" role="alert">
        {t("subscription.seats_keep_too_many", { seats: fmt.number(seats), chosen: fmt.number(kept.length) })}</p>}
      {unknownPeople && <p className="order-error" role="alert">{t("subscription.seats_people_failed")}</p>}
      {error && <p className="order-error" role="alert">{error}</p>}
      <div className="order-actions">
        <Button variant="primary" disabled={busy || !changed || tooMany || unknownPeople} onClick={() => void submit()}>
          {increase ? t("subscription.manage_submit_upgrade") : t("subscription.manage_submit_schedule")}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onClose}>{t("subscription.close")}</Button>
      </div>
    </div>
  </Modal>;
}
