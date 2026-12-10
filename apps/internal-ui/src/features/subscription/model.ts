// Модель раздела «Подписка». Данные приходят из закрытого облачного модуля
// Backoffice по клиентскому маршруту рабочего пространства; продукт показывает
// их владельцу и администраторам организации.
import { fmt, t, tn } from "../../i18n";
import type { PaymentRefund } from "./refund";

export type SubscriptionPayment = {
  id: number;
  order_id: string;
  provider: string;
  amount: number;
  currency: string;
  recorded_at: string;
  kind: string;
  plan: string;
  plan_name: string;
  seats: number;
  period_start: string | null;
  period_end: string | null;
  previous_terms?: { plan_name: string; seats: number } | null;
  refund: PaymentRefund | null;
  refunds?: PaymentRefund[];
  refund_status: PaymentRefund["status"] | null;
  /** Кто и когда подтвердил изменение, из которого вырос этот платёж. */
  confirmed_by: string;
  confirmed_at: string | null;
};

export type SubscriptionInvoice = {
  id: string;
  order_id: string;
  number: string;
  amount: number;
  paid_at: string | null;
  created_at: string;
};

export type Subscription = {
  organization_id: string;
  plan: string;
  plan_name: string;
  seats: number;
  monthly_price: number;
  pending_plan: string | null;
  pending_plan_name: string | null;
  pending_portal_id?: number | null;
  applied_portal_id?: number | null;
  pending_seats: number | null;
  /** Места, сохраняемые у выбранных сотрудников при понижении; null — выбор не задан. */
  pending_memberships: number[] | null;
  pending_price: number | null;
  cancel_scheduled: boolean;
  /** Кто и когда подтвердил запланированное изменение условий или отмену. */
  changed_by: string;
  changed_at: string | null;
  period_start: string;
  period_end: string;
  terms_applied: boolean;
  incoming_volume?: number | null;
  autopay?: {enabled: boolean; card_saved: boolean; next_charge_at: string | null; next_charge_rub: number};
  grace_until: string | null;
  grace_order_id?: string | null;
  pilot_transition?: { reason: "cancel" | "grace"; at: string; previous_plan?: string } | null;
  history_months?: number | null;
  order_id: string | null;
  payments: SubscriptionPayment[];
  invoices: SubscriptionInvoice[];
};

/** «9 950 ₽»: разряды — по языку, знак рубля — из словаря. */
export function money(value: number): string {
  return `${fmt.number(value)} ${t("subscription.currency_symbol")}`;
}

/** «5 мест» / «1 место» — форму выбирает словарь, а не ручное склонение. */
export function seatsLabel(count: number): string {
  return tn("plural.seats", count);
}

/**
 * Условия следующего периода: запланированное изменение, если оно есть, иначе
 * текущие. При запланированной отмене следующий платёж — ноль: организация
 * переходит на бесплатный «Пилот».
 */
export function nextTerms(subscription: Subscription) {
  const scheduled = subscription.pending_plan !== null || subscription.pending_seats !== null;
  return {
    scheduled,
    planName: subscription.pending_plan_name ?? subscription.plan_name,
    seats: subscription.pending_seats ?? subscription.seats,
    price: subscription.cancel_scheduled ? 0 : (subscription.pending_price ?? subscription.monthly_price),
  };
}
