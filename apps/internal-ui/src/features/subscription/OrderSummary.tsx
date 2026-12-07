import { t } from "../../i18n";
import { money, seatsLabel } from "./model";
import type { Order } from "./order";

// Состав заказа: тариф, места и сумма (кадр 08 «Первая оплата» из
// design/cloud/02-payment). Для доплаты за изменение сумма — остаток периода,
// а не месячная стоимость.
export function OrderSummary({ order, paid }: { order: Order; paid: boolean }) {
  const totalLabel = paid ? t("subscription.amount_paid")
    : order.kind === "upgrade" ? t("subscription.amount_due")
    : t("subscription.order_per_month");
  return <section className="order-summary" aria-label={t("subscription.order_initial_title")}>
    <div className="order-price-line">
      <div>
        <h3>{t("subscription.plan_heading", { plan: order.plan_name })}</h3>
        <p>{t("subscription.order_seat_line", {
          seats: seatsLabel(order.seats),
          price: money(order.seat_price),
        })}</p>
      </div>
      <div className="order-total">
        <strong>{money(order.amount)}</strong>
        <span>{totalLabel}</span>
      </div>
    </div>
  </section>;
}
