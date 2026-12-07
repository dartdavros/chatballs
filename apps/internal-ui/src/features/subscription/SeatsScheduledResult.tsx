import { fmt, t } from "../../i18n";
import { StatusPill } from "../../shared/ui";
import type { SeatOccupant } from "../../types";
import { keptNames } from "./keptSeats";
import { money, seatsLabel, type Subscription } from "./model";

// «Уменьшение мест запланировано» кадра 22: что вступит в силу, кто сохранит
// место и что действует до границы периода.
export function SeatsScheduledResult({ subscription, occupants }: {
  subscription: Subscription;
  occupants: SeatOccupant[] | null;
}) {
  const seats = subscription.pending_seats ?? subscription.seats;
  const price = subscription.pending_price ?? subscription.monthly_price;
  const kept = occupants === null ? null : keptNames(occupants, subscription.pending_memberships);
  const free = kept === null ? 0 : Math.max(0, seats - kept.length);
  return <>
    <div className="seats-result-heading">
      <h2>{t("subscription.seats_result_title")}</h2>
      <StatusPill status="pending" label={t("subscription.seats_result_status")} />
    </div>
    <dl className="billing-period seats-result-facts">
      <div>
        <dt>{t("subscription.seats_result_from", { date: fmt.fullDate(subscription.period_end) })}</dt>
        <dd><strong>{t("subscription.seats_result_amount", {
          seats: seatsLabel(seats), amount: money(price),
        })}</strong>
          <small>{subscription.pending_plan_name ?? subscription.plan_name}</small></dd>
      </div>
      {kept !== null && <div>
        <dt>{t("subscription.seats_kept_title")}</dt>
        <dd>{kept.length > 0 ? kept.join(", ") : t("subscription.seats_kept_nobody")}
          {free > 0 && <small>{t("subscription.seats_kept_free", { free: fmt.number(free) })}</small>}
          <small>{t("subscription.seats_lost_note")}</small></dd>
      </div>}
      <div>
        <dt>{t("subscription.seats_result_until")}</dt>
        <dd>{t("subscription.seats_result_until_text", { seats: seatsLabel(subscription.seats) })}
          <small>{t("subscription.seats_result_until_note")}</small></dd>
      </div>
    </dl>
  </>;
}
