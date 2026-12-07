import { describe, expect, it } from "vitest";

import { hasPendingPayment, orderStage, type Order } from "./order";

function order(overrides: Partial<Order> = {}): Order {
  return {
    order_id: "0f1c2b3a-1111-2222-3333-444455556666",
    organization_id: "12345678-1234-1234-1234-123456789abc",
    plan: "team",
    plan_name: "Команда",
    seats: 5,
    amount: 9950,
    currency: "RUB",
    kind: "initial",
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
