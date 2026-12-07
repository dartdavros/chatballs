import { Checkbox } from "antd";
import { fmt, t } from "../../i18n";
import type { SeatOccupant } from "../../types";
import { freeSeats, releasedOccupants } from "./keptSeats";

const STATUS_KEYS = {
  active: "shared.active",
  invited: "shared.invited",
  blocked: "shared.blocked",
} as const;

// «Кому сохранить места» (кадр 22): места остаются только у выбранных
// сотрудников; остальные сохраняются в организации с приостановленным доступом.
export function SeatSelection({ occupants, seats, chosen, effectiveOn, onToggle }: {
  occupants: SeatOccupant[];
  seats: number;
  chosen: number[];
  effectiveOn: string;
  onToggle: (membershipId: number) => void;
}) {
  const released = releasedOccupants(occupants, chosen);
  const free = freeSeats(seats, chosen.length);
  return <section className="seats-people" aria-labelledby="seats-selection-heading">
    <div className="seats-people-heading">
      <h3 id="seats-selection-heading">{t("subscription.seats_keep_title")}</h3>
      <span className="seats-selection-count" aria-live="polite">
        {t("subscription.seats_keep_count", { chosen: fmt.number(chosen.length), seats: fmt.number(seats) })}
      </span>
    </div>
    <div className="seats-people-list" role="group" aria-labelledby="seats-selection-heading">
      {occupants.map((occupant) => <Checkbox key={occupant.membership_id}
        checked={chosen.includes(occupant.membership_id)}
        disabled={chosen.length >= seats && !chosen.includes(occupant.membership_id)}
        onChange={() => onToggle(occupant.membership_id)}>
        <span>{occupant.name}</span><small>{t(STATUS_KEYS[occupant.status])}</small>
      </Checkbox>)}
    </div>
    <p className="seats-selection-effect">
      {t("subscription.seats_keep_effect", { date: fmt.fullDate(effectiveOn) })}
    </p>
    {released.length > 0 && <p className="seats-selection-detail">
      {t("subscription.seats_keep_lost", { names: released.map((occupant) => occupant.name).join(", ") })}</p>}
    {free > 0 && <p className="seats-selection-detail">
      {t("subscription.seats_keep_free", { free: fmt.number(free) })}</p>}
  </section>;
}
