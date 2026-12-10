import { api } from "../../api/client";
import { t } from "../../i18n";
import { seatsLabel, type SubscriptionPayment } from "./model";

export type RefundCategory = "early" | "error";
export type RefundDraft = { category: RefundCategory | ""; comment: string };
export type Payout = {
  status: "waiting" | "partial" | "review" | "complete"; confirmed: string; remaining: string; executed_at: string | null;
};
export type PaymentRefund = {
  id: string; payment_id: number;
  category: RefundCategory | ""; comment: string;
} & ({ status: "requested" | "rejected" } | {
  status: "confirmed"; amount: number; access_ends_at: string | null; access_applied_at: string | null; payout: Payout;
});
export const isCategory = (value: unknown): value is RefundCategory => value === "early" || value === "error";
export const customerRequests = (payment: SubscriptionPayment) =>
  (payment.refunds ?? (payment.refund ? [payment.refund] : [])).filter(r => isCategory(r.category));
export function selectedRequest(payment: SubscriptionPayment, request?: string) {
  const rows = customerRequests(payment);
  return request ? rows.find(r => r.id === request) : rows.find(r => r.status === "requested") ?? rows[0];
}

export function paymentTitle(payment: SubscriptionPayment) {
  const plan = payment.plan_name;
  if (payment.kind === "first") return t("subscription.refund_first", { plan });
  if (payment.kind === "upgrade") {
    const previous = payment.previous_terms;
    if (previous && previous.plan_name !== plan) {
      return t("subscription.refund_plan_change", { plan, seats: seatsLabel(payment.seats) });
    }
    if (previous && payment.seats > previous.seats) {
      const count = payment.seats - previous.seats;
      return count === 1 ? t("subscription.refund_one_seat") : t("subscription.refund_more_seats", { count });
    }
    return t("subscription.order_change_title");
  }
  return t("subscription.plan_heading", { plan });
}

export async function requestRefund(org: string, payment: number, category: RefundCategory, comment: string): Promise<PaymentRefund> {
  const { refund_id, ...receipt } = await api<{ refund_id: string; payment_id: number; status: "requested";
    category: RefundCategory; comment: string }>(
    `/workspace/v1/cloud/organizations/${org}/payments/${payment}/refund-request/`,
    { method: "POST", body: JSON.stringify({ category, comment: comment.trim() }) },
  );
  return { ...receipt, id: refund_id };
}
