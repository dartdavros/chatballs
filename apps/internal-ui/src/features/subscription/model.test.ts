import { describe, expect, it } from "vitest";

import { nextTerms, type Subscription } from "./model";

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
