import { t } from "../../i18n";
import { money } from "./model";
import type { Pricing } from "./pricing";
import "./order-pricing.css";

export function OrderAmounts({ pricing, label, paid = false, outstanding }: {
  pricing: Pricing; label: string; paid?: boolean; outstanding?: string;
}) {
  return <dl className="order-amounts">
    {pricing.discount_rub !== "0.00" && <>
      <div><dt>{label}</dt><dd>{money(pricing.base_rub)}</dd></div>
      <div><dt>{t("subscription.order_discount")}</dt><dd>−{money(pricing.discount_rub)}</dd></div>
    </>}
    <div className="order-total">
      <dt>{t(paid ? "subscription.amount_paid" : "subscription.amount_due")}</dt>
      <dd><strong>{money(outstanding ?? pricing.due_rub)}</strong></dd>
    </div>
  </dl>;
}
