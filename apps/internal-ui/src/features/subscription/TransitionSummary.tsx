import { fmt, t, tn } from "../../i18n";
import type { CloudPlan } from "./management";
import { money } from "./model";

const billingDateFormat = new Intl.DateTimeFormat(fmt.tag(), {
  day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Moscow",
});

export function billingDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return billingDateFormat.formatToParts(date)
    .filter(part => part.type !== "literal").map(part => part.value).join(" ");
}

export function DowngradeSummary({ plan, seats, starts, note, current, amount }: {
  plan: Pick<CloudPlan, "name" | "seat_price">;
  seats: number;
  starts?: string;
  note?: string;
  current?: boolean;
  amount?: number;
}) {
  const heading = current ? t("subscription.portal_current", { plan: plan.name })
    : starts ? t("subscription.portal_plan_from", { date: billingDate(starts) })
    : t("subscription.plan_heading", { plan: plan.name });
  return <section className="order-summary">
    <div className="order-price-line">
      <div><h2>{heading}</h2><p>{t("subscription.portal_seat_price", {
        seats: tn("plural.portal_operator_seats", seats), price: money(plan.seat_price),
      })}</p></div>
      <div className="order-total"><strong>{money(amount ?? plan.seat_price * seats)}</strong>
        <span>{t("subscription.portal_per_month")}</span></div>
    </div>
    {note && <p className="portal-current-note">{note}</p>}
  </section>;
}
