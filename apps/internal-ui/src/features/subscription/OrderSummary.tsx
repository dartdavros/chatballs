import type { ReactNode } from "react";
import { t } from "../../i18n";
import { money, seatsLabel } from "./model";
import { OrderAmounts } from "./OrderAmounts";
import type { Order } from "./order";
import { billingPeriodLabel } from "./pricing";

export function OrderSummary({ order, organization, paid, children }: {
  order: Order; organization: string; paid: boolean; children?: ReactNode;
}) {
  const change = order.kind === "upgrade";
  const replacement = order.can_accept_price ? order.replacement_pricing : null;
  const price = replacement ?? order.pricing;
  const period = billingPeriodLabel(order.period_start, order.period_end, order.kind === "first" && !paid);
  return <section className="order-summary" aria-label={t("subscription.order_summary")}>
    <div className="order-price-line">
      <div>
        <h3>{t("subscription.plan_heading", { plan: order.plan_name })}</h3>
        <p>{t("subscription.order_org", { organization, seats: seatsLabel(order.seats) })}</p>
      </div>
      {period && <span>{period}</span>}
    </div>
    {children}
    <OrderAmounts pricing={price} paid={paid} outstanding={paid || replacement ? undefined : order.outstanding_rub}
      label={t(change ? "subscription.order_extra" : "subscription.order_total")} />
    {price.discount_rub !== "0.00" && <p className="order-hint">
      {change ? t("subscription.order_discount_kept") : t("subscription.order_discount_hint", { amount: money(price.base_rub) })}
    </p>}
  </section>;
}
