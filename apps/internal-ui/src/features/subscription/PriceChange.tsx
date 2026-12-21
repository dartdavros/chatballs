import { t } from "../../i18n";
import { Button } from "../../shared/ui-controls";
import { money } from "./model";

export function PriceChange({ before, after, accept, later, blocked }: {
  before: string; after: string; accept: () => void; later: () => void; blocked: boolean;
}) {
  return <section className="order-payment" aria-live="polite">
    <strong>{t("subscription.order_changed")}</strong>
    <dl className="order-amounts">
      <div><dt>{t("subscription.order_previous")}</dt><dd>{money(before)}</dd></div>
      <div><dt>{t("subscription.order_new")}</dt><dd>{money(after)}</dd></div>
    </dl>
    <div className="order-actions">
      <Button variant="primary" disabled={blocked} onClick={accept}>{t("subscription.order_accept")}</Button>
      <Button variant="secondary" onClick={later}>{t("subscription.order_pay_later")}</Button>
    </div>
  </section>;
}
