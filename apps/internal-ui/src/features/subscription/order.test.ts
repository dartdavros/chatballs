import { setCurrentLanguage } from "@chatballs/shared";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ChangeAmounts } from "./ChangeAmounts";
import { OrderCard } from "./OrderCard";

import { acceptanceBody, currentInvoice, hasPendingPayment, orderStage, paymentBody, paymentStep, type Order } from "./order";

function order(overrides: Partial<Order> = {}): Order {
  return {
    order_id: "0f1c2b3a-1111-2222-3333-444455556666",
    organization_id: "12345678-1234-1234-1234-123456789abc",
    plan: "team",
    plan_name: "Команда",
    seats: 5,
    amount: 9950,
    currency: "RUB",
    kind: "first",
    invoice_status: "none",
    invitation: { status: "none", editable: true, discount_saved: false, discount_months_remaining: 0 },
    pricing: { base_rub: "9950.00", discount_rub: "0.00", due_rub: "9950.00", currency: "RUB",
      revision: "a".repeat(64), discount_months_remaining: 0 },
    replacement_pricing: null,
    price_current: true,
    price_change_reason: null,
    can_accept_price: false,
    can_retry_payment: true,
    outstanding_rub: "9950.00",
    next_payment: null,
    seat_price: 1990,
    monthly_price: 9950,
    period_start: null,
    period_end: null,
    paid_at: null,
    applied_at: null,
    provider: null,
    payments: [],
    invoices: [],
    ...overrides,
  };
}

describe("orderStage", () => {
  it("is pending until the provider payment is confirmed", () => {
    expect(orderStage(order())).toBe("pending");
  });

  it("separates a confirmed payment from the applied conditions", () => {
    expect(orderStage(order({ paid_at: "2026-12-03T12:00:00Z" }))).toBe("received");
    expect(orderStage(order({ paid_at: "2026-12-03T12:00:00Z", applied_at: "2026-12-03T12:05:00Z" }))).toBe("applied");
  });
});

describe("hasPendingPayment", () => {
  it("recognises a YooKassa payment that is not confirmed yet", () => {
    expect(hasPendingPayment(order({
      payments: [{ id: 1, provider: "yookassa", amount: 9950, currency: "RUB", status: "pending", recorded_at: null }],
    }))).toBe(true);
    expect(hasPendingPayment(order({
      payments: [{ id: 1, provider: "yookassa", amount: 9950, currency: "RUB", status: "confirmed", recorded_at: "2026-12-03T12:00:00Z" }],
    }))).toBe(false);
  });
});

describe("price and payment gates", () => {
  it("binds payment to the accepted revision and never starts checkout on a changed price", () => {
    const accepted = order();
    expect(JSON.parse(paymentBody(accepted, { renewMonthly: true }))).toEqual({
      renewMonthly: true, quote_revision: accepted.pricing.revision,
    });
    const changed = order({
      price_current: false, can_accept_price: true, can_retry_payment: false, price_change_reason: "price_changed",
      replacement_pricing: { ...accepted.pricing, revision: "b".repeat(64) },
    });
    expect(paymentStep(changed)).toBe("changed");
    expect(() => paymentBody(changed, { renewMonthly: false })).toThrow();
    expect(paymentStep({ ...changed, can_accept_price: false })).toBe("pending");
  });

  it("never pays again during reconciliation, partial settlement or after receipt", () => {
    for (const blocked of [order({ can_retry_payment: false }), order({ outstanding_rub: "300.01" }),
      order({ paid_at: "2026-12-03T12:00:00Z" }), order({ applied_at: "2026-12-03T12:05:00Z" })]) {
      expect(() => paymentBody(blocked, { renewMonthly: false })).toThrow();
    }
  });

  it("only allows a canceled attempt to be retried with server permission", () => {
    const canceled = order({ payments: [{ id: 1, provider: "yookassa", amount: 9950, currency: "RUB",
      status: "canceled", recorded_at: null }] });
    expect(paymentStep(canceled)).toBe("failed");
    expect(paymentStep({ ...canceled, can_retry_payment: false })).toBe("pending");
    expect(paymentStep({ ...canceled, payments: [{ ...canceled.payments[0], status: "pending" }] })).toBe("pending");
  });
});

describe("order actions", () => {
  function card(value: Order) {
    setCurrentLanguage("ru");
    return renderToStaticMarkup(createElement(OrderCard, {
      order: value, organization: value.organization_id,
      reload() {}, receive() {}, openSubscription() {},
    })).replace(/\s/g, " ");
  }

  it("defers missing dates until the first payment and prefers the actual exclusive period", () => {
    const pending = "Период определится после оплаты";
    expect(card(order({ period_start: "2026-12-01T10:00:00Z", period_end: null }))).toContain(pending);
    expect(card(order({ period_start: null, period_end: null }))).toContain(pending);
    const paid = order({ paid_at: "2026-12-03T12:00:00Z" });
    expect(card(paid)).not.toContain(pending);
    expect(card(paid)).not.toContain("03.12.2026");
    expect(card({ ...paid, period_start: paid.paid_at, period_end: null })).not.toContain("02.01.2027");
    expect(card({ ...paid, kind: "renewal", period_start: null, period_end: "2027-01-03T12:00:00Z" }))
      .not.toContain("03.12.2026");
    const start = "2026-12-04T07:00:00Z";
    expect(card({ ...paid, period_start: start, period_end: "2027-01-04T07:00:00Z" }))
      .toContain("04.12.2026 – 04.01.2027");
    expect(card({ ...paid, kind: "upgrade", period_start: start, period_end: "2027-01-04T00:00:00+03:00" }))
      .toContain("04.12.2026 – 03.01.2027");
  });

  it("uses the top-up quote dates and never copies Pilot dates to the new purchase", () => {
    const { pricing, seats, plan_name } = order();
    const quote = { pricing, seats, next_payment: null, period_start: "2026-12-29T22:00:00Z", period_end: "2027-01-03T21:00:00Z" };
    const charge = renderToStaticMarkup(createElement(ChangeAmounts, { quote, plan: plan_name }));
    expect(charge).toContain("Доплата с 30.12.2026 по 03.01.2027");
    const first = renderToStaticMarkup(createElement(ChangeAmounts, {
      first: true, quote: { ...quote, period_start: null }, plan: plan_name,
    }));
    expect(first).toContain("Период определится после оплаты");
    expect(first).not.toContain("03.01.2027");
  });

  it("only opens a current invoice and never offers checkout in parallel", () => {
    const invoice = { id: "1", number: "1", amount: 9950, paid_at: null, created_at: "2026-12-03T12:00:00Z",
      payer_display_name: "ИП · … 9012", price_revision: order().pricing.revision, is_current: true };
    const issued = order({ invoices: [invoice], invoice_status: "issued", can_retry_payment: false });
    expect(card(issued)).toContain("Счёт № 1 · ИП · … 9012");
    expect(card({ ...issued, invoices: [{ ...invoice, payer_display_name: null }] })).not.toContain("Счёт № 1 ·");
    expect(paymentStep(issued)).toBe("invoice");
    expect(() => paymentBody(issued, { renewMonthly: false })).toThrow();
    expect(currentInvoice(order({ invoices: [{ ...invoice, is_current: false }] }))).toBeUndefined();
    expect(currentInvoice({ ...issued, price_current: false })).toBeUndefined();
    expect(currentInvoice({ ...issued, outstanding_rub: "12.99" })).toBeUndefined();
  });

  it("keeps the previous invoice unavailable until consent and issuance of the new version", () => {
    const original = order();
    const previous = { id: "1", number: "1", amount: original.amount, paid_at: null, created_at: "2026-12-03T12:00:00Z",
      payer_display_name: null, price_revision: original.pricing.revision, is_current: false };
    const replacement = { ...original.pricing, due_rub: "8955.00", discount_rub: "995.00", revision: "b".repeat(64) };
    const consent = order({ invoices: [previous], invoice_status: "confirm_price", price_current: false,
      can_accept_price: true, can_retry_payment: false, replacement_pricing: replacement });
    expect(JSON.parse(acceptanceBody(consent))).toEqual({ quote_revision: replacement.revision });
    expect(card(consent)).toContain("Принять новую сумму");
    expect(card(consent)).not.toContain("Распечатать счёт");
    const updated = order({ invoices: [previous], pricing: replacement, amount: 8955, outstanding_rub: "8955.00" });
    for (const invoice_status of ["issuing", "unknown"] as const) {
      const waiting = { ...updated, invoice_status };
      const html = card(waiting);
      expect(html).toContain("Пересчёт счёта");
      expect(html).toContain("Проверить статус");
      expect(html).not.toContain("Распечатать счёт");
      expect(html).not.toContain("Получить счёт");
      expect(() => paymentBody(waiting, { renewMonthly: false })).toThrow();
      expect(() => paymentBody(waiting, { kind: "legal", name: "", inn: "", kpp: "", address: "" })).toThrow();
    }
    const manual = order({ ...updated, invoice_status: "details_required" });
    expect(card(manual)).toContain("Получить счёт");
    expect(JSON.parse(paymentBody(manual, { kind: "legal", name: "", inn: "", kpp: "", address: "" })).quote_revision)
      .toBe(replacement.revision);
    expect(card(manual)).not.toContain("Перейти к оплате");
    expect(() => paymentBody(manual, { renewMonthly: false })).toThrow();
    const issued = order({ ...updated, invoice_status: "issued", invoices: [previous,
      { ...previous, id: "2", number: "2", amount: 8955, price_revision: replacement.revision, is_current: true }] });
    expect(card(issued)).toContain("Счёт № 2");
    expect(card(issued)).not.toContain("Счёт № 1");
    expect(card(issued)).toContain("Распечатать счёт");
  });

  it("opens the services chat without attaching the invitation or account", () => {
    const html = card(order({ invitation: { ...order().invitation, status: "conflict" } }));
    expect(html).toContain('href="https://chatballs.ru/services/#open-chat"');
  });

  it("shows both totals and requires a separate confirmation before paying", () => {
    const accepted = order();
    const html = card(order({
      price_current: false, can_retry_payment: false, can_accept_price: true,
      replacement_pricing: { ...accepted.pricing, due_rub: "8955.00", discount_rub: "995.00", revision: "b".repeat(64) },
    }));
    expect(html).toContain("9 950 ₽");
    expect(html).toContain("8 955 ₽");
    expect(html).toContain("−995 ₽");
    expect(html).toContain("Принять новую сумму");
    expect(html).not.toContain("Перейти к оплате");
  });

  it("never exposes promo entry or payment actions while verifying receipt", () => {
    const html = card(order({ can_retry_payment: false }));
    expect(html).toContain("Проверить статус");
    expect(html).not.toContain("Есть промокод?");
    expect(html).not.toContain("Перейти к оплате");
    expect(html).not.toContain("Повторить оплату");
  });
});
