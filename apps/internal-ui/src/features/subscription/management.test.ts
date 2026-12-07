import { describe, expect, it } from "vitest";

import { incomingFor, monthlyPrice, type CloudPlan } from "./management";

function plan(overrides: Partial<CloudPlan> = {}): CloudPlan {
  return {
    code: "team",
    name: "Команда",
    seat_price: 1990,
    incoming: 1500,
    incoming_basis: "seat",
    seat_limit: null,
    history_months: 3,
    ...overrides,
  };
}

describe("monthlyPrice", () => {
  it("multiplies the seat price by the paid seats", () => {
    expect(monthlyPrice(plan(), 5)).toBe(9950);
    expect(monthlyPrice(plan(), 6)).toBe(11940);
  });
});

describe("incomingFor", () => {
  it("counts a per-seat plan by seats and an organization plan once", () => {
    expect(incomingFor(plan(), 5)).toBe(7500);
    expect(incomingFor(plan({ code: "pilot", incoming: 300, incoming_basis: "organization" }), 2)).toBe(300);
  });
});
