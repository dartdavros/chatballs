import { useEffect, useState } from "react";
import { t } from "../../i18n";
import type { SeatUsage } from "../../types";
import { fetchSeatUsage } from "./seats";

// «Операторские места» кадра 20 макета «Подписка»: оплачено, занято,
// зарезервировано, свободно. Числа приходят из открытого Chatballs; пока их
// нет (нет применённых условий), блок не показывается.
export function SeatSummary({ pilot = false }: { pilot?: boolean }) {
  const [usage, setUsage] = useState<SeatUsage | null>(null);

  useEffect(() => {
    let alive = true;
    fetchSeatUsage()
      .then((value) => { if (alive) setUsage(value); })
      .catch(() => { if (alive) setUsage(null); });
    return () => { alive = false; };
  }, []);

  if (!usage) return null;
  return <section className="management-seats" aria-labelledby="subscription-seats-heading">
    <h3 id="subscription-seats-heading">{t("subscription.seats_title")}
      <button type="button" className="ui-icon-button is-bare management-help"
        aria-label={t("subscription.seats_help_label")} data-tip={t("subscription.seats_help")}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
          <path d="M12 17h.01" />
        </svg>
      </button>
    </h3>
    <dl className="management-seat-counts">
      <div><dt>{t(pilot ? "reports.total" : "subscription.seats_paid")}</dt><dd>{usage.paid}</dd></div>
      <div><dt>{t("subscription.seats_occupied")}</dt><dd>{usage.occupied}</dd></div>
      <div><dt>{t("subscription.seats_reserved")}</dt><dd>{usage.reserved}</dd></div>
      <div><dt>{t("subscription.seats_free")}</dt><dd>{usage.free}</dd></div>
    </dl>
  </section>;
}
