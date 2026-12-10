// Заказ подписки и оплата. Читается и оплачивается с клиентского маршрута
// рабочего пространства; служебные счета и подтверждения остаются в закрытом
// модуле Backoffice.
import { api } from "../../api/client";

export type OrderPayment = {
  id: number;
  provider: string;
  amount: number;
  currency: string;
  status: string;
  recorded_at: string | null;
};

export type OrderInvoice = {
  id: string;
  number: string;
  amount: number;
  paid_at: string | null;
  created_at: string;
};

export type Order = {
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

export function startCheckout(organizationId: string, orderId: string, renewMonthly = false): Promise<{ confirmation_url: string }> {
  return api<{ confirmation_url: string }>(`${base(organizationId, orderId)}/checkout/`, {
    method: "POST", body: JSON.stringify({ renewMonthly }),
  });
}

export function createInvoice(
  organizationId: string, orderId: string, buyer: InvoiceBuyer,
): Promise<{ invoice_id: string; number: string }> {
  return api<{ invoice_id: string; number: string }>(`${base(organizationId, orderId)}/invoice/`, {
    method: "POST", body: JSON.stringify(buyer),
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
