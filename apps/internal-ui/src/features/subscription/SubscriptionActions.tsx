import { useEffect, useState } from "react";
import { fmt, t } from "../../i18n";
import { Avatar } from "../../shared/ui";
import { Button } from "../../shared/ui-controls";
import type { SeatOccupant } from "../../types";
import { ChangePlanDialog } from "./ChangePlanDialog";
import { ChangeSeatsDialog } from "./ChangeSeatsDialog";
import { RenewalDialog } from "./RenewalDialog";
import { RefundDialog } from "./RefundDialog";
import { keptNames } from "./keptSeats";
import { fetchPlans, type CloudPlan } from "./management";
import { fetchSeatUsage } from "./seats";
import type { Subscription, SubscriptionPayment } from "./model";

type Opened = "plan" | "seats" | "renewal" | null;

// Действия управления подпиской на текущем экране. Пока есть незавершённая
// оплата или запланированная отмена, смена условий недоступна.
export function SubscriptionActions({ subscription, refundPayment, onRefundClosed, onChanged, onUpgrade, onPilotConnections, pilotConnectionsLabel }: {
  subscription: Subscription;
  refundPayment: SubscriptionPayment | null;
  onRefundClosed: () => void;
  onChanged: () => void;
  onUpgrade: (orderId: string) => void;
  onPilotConnections?: () => void;
  pilotConnectionsLabel?: string;
}) {
  const [opened, setOpened] = useState<Opened>(null);
  const [plans, setPlans] = useState<CloudPlan[]>([]);
  // Кто занимает место: нужно выбору сохраняемых мест при понижении (кадр 22).
  // null — список ещё не получен или не загрузился.
  const [occupants, setOccupants] = useState<SeatOccupant[] | null>(null);

  useEffect(() => {
    fetchPlans(subscription.organization_id).then((result) => setPlans(result.items)).catch(() => setPlans([]));
  }, [subscription.organization_id]);

  useEffect(() => {
    let alive = true;
    setOccupants(null);
    fetchSeatUsage()
      .then((usage) => { if (alive) setOccupants(usage?.occupants ?? []); })
      .catch(() => { if (alive) setOccupants(null); });
    return () => { alive = false; };
  }, [subscription.organization_id]);

  const kept = occupants === null ? null : keptNames(occupants, subscription.pending_memberships);
  const nextSeats = subscription.pending_seats ?? subscription.seats;
  const keptFree = kept === null ? 0 : Math.max(0, nextSeats - kept.length);

  const currentPlan = plans.find((plan) => plan.code === subscription.plan) ?? null;
  const blocked = Boolean(subscription.order_id) || subscription.cancel_scheduled;
  const scheduled = subscription.pending_plan !== null || subscription.pending_seats !== null;

  return <>
    <div className="order-actions subscription-actions">
      <Button variant="primary" disabled={blocked} onClick={() => setOpened("plan")}>{t("subscription.change_plan")}</Button>
      <Button variant="secondary" disabled={blocked} onClick={() => setOpened("seats")}>{t("subscription.change_seats")}</Button>
      <Button variant="secondary" onClick={() => setOpened("renewal")}>{t("subscription.renewal")}</Button>
      {onPilotConnections && <Button variant="secondary" onClick={onPilotConnections}>
        {pilotConnectionsLabel ?? t("pilot_connections.choose")}
      </Button>}
    </div>
    {subscription.order_id && <p className="order-hint">{t("subscription.manage_blocked_payment")}</p>}
    {subscription.cancel_scheduled && <p className="order-hint">{t("subscription.manage_blocked_cancel")}</p>}
    {scheduled && <p className="order-hint">{t("subscription.manage_scheduled_saved")}</p>}
    {kept !== null && <p className="order-hint">
      {t("subscription.seats_kept_title")}{": "}
      {kept.length > 0 ? kept.join(", ") : t("subscription.seats_kept_nobody")}
      {keptFree > 0 && <>{" "}<small>{t("subscription.seats_kept_free", { free: fmt.number(keptFree) })}</small></>}
    </p>}
    {subscription.cancel_scheduled && subscription.changed_by && <p className="billing-author">
      <Avatar employee={{ fullName: subscription.changed_by, email: "", avatarUrl: "" }} />
      <span>{t("subscription.cancelled_by", { name: subscription.changed_by })}</span>
      {subscription.changed_at && <time dateTime={subscription.changed_at}>{fmt.shortDateTime(subscription.changed_at)}</time>}
    </p>}
    {scheduled && !subscription.cancel_scheduled && subscription.changed_by && <p className="billing-author">
      <Avatar employee={{ fullName: subscription.changed_by, email: "", avatarUrl: "" }} />
      <span>{t("subscription.scheduled_by", { name: subscription.changed_by })}</span>
      {subscription.changed_at && <time dateTime={subscription.changed_at}>{fmt.shortDateTime(subscription.changed_at)}</time>}
    </p>}
    <ChangePlanDialog open={opened === "plan"} subscription={subscription} openCancellation={() => setOpened("renewal")}
      onClose={() => setOpened(null)}
      onUpgrade={(orderId) => { setOpened(null); onUpgrade(orderId); }} onScheduled={() => { setOpened(null); onChanged(); }} />
    <ChangeSeatsDialog open={opened === "seats"} subscription={subscription} plan={currentPlan} occupants={occupants}
      onClose={() => setOpened(null)}
      onUpgrade={(orderId) => { setOpened(null); onUpgrade(orderId); }} onScheduled={() => { setOpened(null); onChanged(); }} />
    <RenewalDialog open={opened === "renewal"} subscription={subscription} onClose={() => setOpened(null)}
      onChanged={() => { setOpened(null); onChanged(); }} />
    <RefundDialog open={refundPayment !== null} subscription={subscription} payment={refundPayment}
      onClose={onRefundClosed} onChanged={() => { onRefundClosed(); onChanged(); }} />
  </>;
}
