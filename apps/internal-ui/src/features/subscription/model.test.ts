import { setCurrentLanguage } from "@chatballs/shared";
import { describe, expect, it } from "vitest";
import { billingPeriodLabel, shortBillingDate } from "./pricing";

import { currentPrice, money, nextTerms, type Subscription } from "./model";

function subscription(overrides: Partial<Subscription> = {}): Subscription {
  return {
    organization_id: "0f1c2b3a-0000-0000-0000-000000000000",
    plan: "team",
    plan_name: "Команда",
    seats: 5,
    monthly_price: 9950,
    pending_plan: null,
    pending_plan_name: null,
    pending_seats: null,
    pending_memberships: null,
    pending_price: null,
    cancel_scheduled: false,
    changed_by: "",
    changed_at: null,
    period_start: "2026-12-03T12:00:00Z",
    period_end: "2027-01-03T12:00:00Z",
    terms_applied: true,
    grace_until: null,
    order_id: null,
    payments: [],
    invoices: [],
    ...overrides,
  };
}

describe("nextTerms", () => {
  it("keeps the current conditions when nothing is scheduled", () => {
    expect(nextTerms(subscription())).toEqual({ scheduled: false, planName: "Команда", seats: 5, price: 9950 });
  });

  it("shows the scheduled change as the next conditions", () => {
    const next = nextTerms(subscription({ pending_plan: "scale", pending_plan_name: "Масштаб", pending_seats: 8, pending_price: 31200 }));
    expect(next).toEqual({ scheduled: true, planName: "Масштаб", seats: 8, price: 31200 });
  });

  it("prices a scheduled cancellation at zero", () => {
    const next = nextTerms(subscription({ cancel_scheduled: true }));
    expect(next.price).toBe(0);
  });
});

describe("Cloud amounts", () => {
  it("displays the exclusive end as the last paid calendar day in Moscow", () => {
    setCurrentLanguage("ru");
    expect(shortBillingDate("2026-12-31T21:00:00Z", true)).toBe("31.12.2026");
    expect(shortBillingDate("2026-12-31T21:00:00Z")).toBe("01.01.2027");
    expect(shortBillingDate("2027-01-01T00:00:00.000001+03:00", true)).toBe("01.01.2027");
    expect(shortBillingDate("2026-12-31T21:15:00Z", true)).toBe("01.01.2027");
  });

  it("keeps a known pilot period, with the approved fallback only before a first purchase", () => {
    setCurrentLanguage("ru");
    expect(billingPeriodLabel(null, null, true)).toBe("Период определится после оплаты");
    expect(billingPeriodLabel(null, null, false)).toBeNull();
    expect(billingPeriodLabel(subscription().period_start, subscription().period_end, true))
      .toBe("03.12.2026 – 03.01.2027");
  });

  it("keeps kopecks, including the final zero, in rubles", () => {
    setCurrentLanguage("ru");
    expect(money("123.40")).toBe("123,40 ₽");
    expect(money(123.4)).toBe("123,40 ₽");
    expect(money("9007199254740993.01").replace(/\s/g, "")).toBe("9007199254740993,01₽");
  });

  it("uses the current period and the server forecast independently for manual renewal", () => {
    const pricing = { base_rub: "5970.00", discount_rub: "597.00", due_rub: "5373.00", currency: "RUB",
      revision: "a".repeat(64), discount_months_remaining: 0 };
    const value = subscription({ seats: 3, monthly_price: 5970, pricing, discount_month: 3,
      next_payment: { plan: "team", seats: 3, at: subscription().period_end,
        pricing: { ...pricing, discount_rub: "0.00", due_rub: "5970.00" } },
      autopay: { enabled: false, card_saved: true, next_charge_at: null, next_charge_rub: 0 } });
    expect(currentPrice(value)).toBe("5373.00");
    expect(nextTerms(value).price).toBe("5970.00");
    const automatic = { ...value, autopay: { enabled: true, card_saved: true,
      next_charge_at: value.period_end, next_charge_rub: 5373.10 } };
    expect(nextTerms(automatic).price).toBe(5373.1);
    expect(nextTerms({ ...automatic, cancel_scheduled: true }).price).toBe(0);
  });
});
