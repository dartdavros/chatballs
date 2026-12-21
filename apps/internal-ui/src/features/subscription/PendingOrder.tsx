import { useEffect, useState } from "react";
import { t } from "../../i18n";
import { LoadingState, StatusPill } from "../../shared/ui";
import { Button } from "../../shared/ui-controls";
import { seatsLabel } from "./model";
import { fetchOrder, orderStage, type Order } from "./order";

type Props = {
  organization: string; id: string;
  openOrder: (id: string) => void; refresh: () => Promise<void>;
};

export function PendingOrder({ organization, id, openOrder, refresh }: Props) {
  const [order, setOrder] = useState<Order | null>();
  useEffect(() => {
    let active = true;
    fetchOrder(organization, id)
      .then(value => {
        if (active) setOrder(value.order_id === id && value.organization_id === organization ? value : null);
      })
      .catch(() => { if (active) setOrder(null); });
    return () => { active = false; };
  }, [organization, id]);

  const received = order && orderStage(order) !== "pending";
  return <section className="administration-card order-pending">
    {order === undefined ? <LoadingState variant="inline" /> : <>
      <div className="subscription-card-heading">
        <h2>{t(order?.kind === "upgrade" ? "subscription.order_change_title" : "subscription.order_initial_title")}</h2>
        {order && <StatusPill status="pending" label={t(received ? "subscription.order_received" : "subscription.order_pending")} />}
      </div>
      <p className="order-hint">{order
        ? t("subscription.order_pending_terms", { plan: order.plan_name, seats: seatsLabel(order.seats) })
        : t("subscription.order_load_failed")}</p>
      {received && <p className="order-hint">{t("subscription.order_received_hint")}</p>}
      <div className="order-actions">
        <Button variant="secondary" onClick={() => { if (received) void refresh(); else openOrder(id); }}>
          {t(received ? "subscription.order_update" : "subscription.order_open")}
        </Button>
      </div>
    </>}
  </section>;
}
