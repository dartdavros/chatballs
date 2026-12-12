import { language, t } from "../../i18n";
import { pathFromRoute } from "../../router";

export type SeatAvailabilityProps = { free: number | null; organizationId: string };

export function SeatAvailability({ free, organizationId }: SeatAvailabilityProps) {
  return (
    <div className="seat-availability">
      <span role="status">
        {free === null ? t("employees.refresh") : (
          <>{t("employees.free_seats")}: <strong>{free.toLocaleString(language())}</strong></>
        )}
      </span>
      <a className="secondary-button" href={pathFromRoute("subscription", null, organizationId)}
        target="_blank" rel="noopener" aria-description={t("employees.new_tab")}>
        {t("subscription.change_plan")}
      </a>
    </div>
  );
}
