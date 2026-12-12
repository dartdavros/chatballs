import { t } from "../../i18n";
import { CreateStep } from "./EmployeeCreateFields";
import { ROLE_OPTIONS } from "./employeeRoles";
import { SeatAvailability, type SeatAvailabilityProps } from "./SeatAvailability";

export type InviteRole = (typeof ROLE_OPTIONS)[number]["value"];

export function hasInviteSeat(role: InviteRole, free: number | null) {
  return role === "ADMIN" || (free !== null && free > 0);
}

export function CloudInviteRole({ role, onChange, seats }: {
  role: InviteRole;
  onChange: (role: InviteRole) => void;
  seats: SeatAvailabilityProps;
}) {
  return (
    <CreateStep number="2" title={t("common.role")}>
      <div className="employee-choice-list" role="radiogroup" aria-label={t("common.role")}>
        {ROLE_OPTIONS.map(option => (
          <label key={option.value} className={`employee-choice invite-role${role === option.value ? " is-on" : ""}`}>
            <input type="radio" name="role" aria-label={option.label} checked={role === option.value}
              onChange={() => onChange(option.value)} />
            <i aria-hidden="true">{role === option.value && <span />}</i>
            <span><strong>{option.label}</strong><small>{option.description}</small></span>
          </label>
        ))}
      </div>
      {role === "EMPLOYEE" && <SeatAvailability {...seats} />}
    </CreateStep>
  );
}
