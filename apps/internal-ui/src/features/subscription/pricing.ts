import { fmt, t } from "../../i18n";

// Client-facing projection only. The server owns eligibility, period counts and all prices.
export type Pricing = {
  base_rub: string;
  discount_rub: string;
  due_rub: string;
  currency: string;
  revision: string;
  discount_months_remaining: number;
};

export type InvitationStatus = "none" | "eligible" | "invalid" | "expired" | "paying_customer" | "conflict" | "unavailable";

export type Invitation = {
  status: InvitationStatus;
  editable: boolean;
  discount_saved: boolean;
  discount_months_remaining: number;
};

export type NextPayment = {
  at: string | null;
  plan: string;
  seats: number;
  pricing: Pricing;
};

export function validPrice(price?: Pricing | null): price is Pricing {
  return !!price && price.currency === "RUB" && /^[0-9a-f]{64}$/.test(price.revision)
    && [price.base_rub, price.discount_rub, price.due_rub].every(value =>
      typeof value === "string" && /^\d+\.\d{2}$/.test(value));
}

export function shortBillingDate(instant: string, lastDay = false) {
  const format = new Intl.DateTimeFormat(fmt.tag(), {
    day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Moscow",
  });
  const date = new Date(instant);
  // JS drops microseconds. If any were dropped, the parsed instant already precedes the boundary.
  const submillis = instant.match(/\.\d{3}(\d+)/)?.[1];
  if (lastDay && !/[1-9]/.test(submillis ?? "")) date.setTime(date.getTime() - 1);
  return format.format(date);
}

export function billingPeriodLabel(start: string | null, end: string | null, beforeFirstPayment: boolean) {
  if (!start || !end) return beforeFirstPayment ? t("subscription.period_after_payment") : null;
  return t("subscription.order_dates", {
    start: shortBillingDate(start), end: shortBillingDate(end, true),
  });
}
