// Заказ подписки и оплата. Читается и оплачивается с клиентского маршрута
// рабочего пространства; служебные счета и подтверждения остаются в закрытом
// модуле Backoffice.
import { api } from "../../api/client";
import { validPrice, type Invitation, type InvitationStatus, type NextPayment, type Pricing } from "./pricing";

export type OrderPayment = {
  id: number;
  provider: string;
  amount: number;
  currency: string;
  status: string;
  recorded_at: string | null;
};

export type OrderInvoice = {
  payer_display_name: string | null;
  price_revision: string;
  is_current: boolean;
  id: string;
  number: string;
  amount: number;
  paid_at: string | null;
  created_at: string;
};

export type InvoiceStatus = "none" | "confirm_price" | "issuing" | "unknown" | "details_required" | "issued";

export type Order = {
  invoice_status: InvoiceStatus;
  invitation: Invitation;
  pricing: Pricing;
  replacement_pricing: Pricing | null;
  next_payment: NextPayment | null;
  price_current: boolean;
  can_accept_price: boolean;
  can_retry_payment: boolean;
  price_change_reason: "invitation_expired" | "price_changed" | null;
  outstanding_rub: string;
  order_id: string;
  organization_id: string;
  plan: string;
  plan_name: string;
  seats: number;
  amount: number;
  currency: string;
  kind: string;
  seat_price: number;
  monthly_price: number;
  period_start: string | null;
  period_end: string | null;
  paid_at: string | null;
  applied_at: string | null;
  provider: string | null;
  resume_payment_url?: string | null;
  payments: OrderPayment[];
  invoices: OrderInvoice[];
};

export type InvoiceBuyer = {
  inn: string;
  kind: "legal" | "entrepreneur";
  name: string;
  kpp: string;
  address: string;
};

function base(organizationId: string, orderId: string): string {
  return `/workspace/v1/cloud/organizations/${organizationId}/orders/${orderId}`;
}

export function fetchOrder(organizationId: string, orderId: string): Promise<Order> {
  return api<Order>(`${base(organizationId, orderId)}/`);
}

export function applyCode(order: Order, code: string) {
  return api<{ status: InvitationStatus; order: Order }>(`${base(order.organization_id, order.order_id)}/invitation/`, {
    method: "POST", body: JSON.stringify({ code: code.trim() }),
  });
}

export function acceptanceBody(order: Order) {
  const replacement = order.replacement_pricing;
  if (paymentStep(order) !== "changed" || !replacement) throw new Error("price_unavailable");
  return JSON.stringify({ quote_revision: replacement.revision });
}

export function acceptPrice(order: Order) {
  return api<Order>(`${base(order.organization_id, order.order_id)}/price/`, {
    method: "POST", body: acceptanceBody(order),
  });
}

export function paymentBody(order: Order, fields: InvoiceBuyer | { renewMonthly: boolean }) {
  const step = paymentStep(order);
  const manualInvoice = step === "details" && "inn" in fields;
  if (!manualInvoice && step !== "open" && step !== "failed") throw new Error("payment_unavailable");
  return JSON.stringify({ ...fields, quote_revision: order.pricing.revision });
}

export function startCheckout(order: Order, renewMonthly = false) {
  return api<{ confirmation_url: string }>(`${base(order.organization_id, order.order_id)}/checkout/`, {
    method: "POST", body: paymentBody(order, { renewMonthly }),
  });
}

export function createInvoice(order: Order, buyer: InvoiceBuyer) {
  return api<{ invoice_id: string; number: string }>(`${base(order.organization_id, order.order_id)}/invoice/`, {
    method: "POST", body: paymentBody(order, buyer),
  });
}

export function invoicePdfUrl(organizationId: string, orderId: string, invoiceId: string): string {
  return `${base(organizationId, orderId)}/invoices/${invoiceId}/pdf/`;
}

/** Адрес страницы заказа — тот же, что возвращает пользователя ЮKassa. */
export function orderPath(organizationId: string, orderId: string): string {
  return `/organizations/${organizationId}/subscription/orders/${orderId}`;
}

export type OrderStage = "pending" | "received" | "applied";

/** Оплаченные условия применяются один раз; до этого оплата может быть получена. */
export function orderStage(order: Order): OrderStage {
  if (order.applied_at) return "applied";
  if (order.paid_at) return "received";
  return "pending";
}

/** Оплата картой начата, но провайдер ещё не подтвердил её. */
export function hasPendingPayment(order: Order): boolean {
  return order.payments.some((payment) => payment.status === "pending");
}

export function currentInvoice(order: Order) {
  if (order.invoice_status !== "issued" || !order.price_current) return undefined;
  if (!order.paid_at && order.outstanding_rub !== order.pricing.due_rub) return undefined;
  return order.invoices.find(invoice => invoice.is_current &&
    (!invoice.price_revision || invoice.price_revision === order.pricing.revision));
}

export function paymentStep(order: Order) {
  const stage = orderStage(order);
  if (stage !== "pending") return stage;
  const invoice = order.invoice_status;
  if (invoice === "issuing" || invoice === "unknown") return "reprice";
  if (!validPrice(order.pricing) || hasPendingPayment(order)) return "pending";
  if (!order.price_current) {
    if ((invoice === "confirm_price" || invoice === "none") &&
      order.can_accept_price && validPrice(order.replacement_pricing)) return "changed";
    return order.invoices.length ? "reprice" : "pending";
  }
  if (invoice === "issued") return currentInvoice(order) ? "invoice" : "pending";
  if (order.outstanding_rub !== order.pricing.due_rub || order.replacement_pricing) return "pending";
  if (invoice === "details_required") return "details";
  if (invoice !== "none" || !order.can_retry_payment || order.invoices.length) return "pending";
  if (order.payments[0]?.status === "canceled") return "failed";
  return "open";
}
