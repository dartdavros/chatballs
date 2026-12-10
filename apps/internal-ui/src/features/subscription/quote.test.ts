import { describe, expect, it } from "vitest";

import { dueNow, historyFrom, nextMonthlyBoundary, periodicContacts, remainingShare } from "./quote";

const PERIOD = { start: "2026-12-03T12:00:00Z", end: "2027-01-03T12:00:00Z" };

describe("remainingShare", () => {
  it("is half the period at its middle, as in the control example", () => {
    expect(remainingShare(PERIOD.start, PERIOD.end, new Date("2026-12-19T00:00:00Z"))).toBeCloseTo(0.5, 3);
  });

  it("never leaves the period", () => {
    expect(remainingShare(PERIOD.start, PERIOD.end, new Date("2026-11-01T00:00:00Z"))).toBe(1);
    expect(remainingShare(PERIOD.start, PERIOD.end, new Date("2027-02-01T00:00:00Z"))).toBe(0);
  });
});

describe("dueNow", () => {
  it("charges the monthly difference for the rest of the period", () => {
    // Шестое место «Команды» в середине периода — 995 ₽ (контрольный пример тарифов).
    expect(dueNow(1990 * 5, 1990 * 6, 0.5)).toBe(995);
  });

  it("never charges when the conditions get cheaper", () => {
    expect(dueNow(1990 * 5, 990 * 5, 0.5)).toBe(0);
  });
});

describe("periodicContacts", () => {
  it("adds the share of the period to the current volume", () => {
    expect(periodicContacts(7500, 9000, 0.5)).toBe(8250);
  });
});

describe("historyFrom", () => {
  it("moves the floor back by the plan's history", () => {
    expect(historyFrom(PERIOD.end, 3)).toBe("2026-10-03T12:00:00.000Z");
    expect(historyFrom("not a date", 3)).toBeNull();
  });
});

it("quotes subsequent changes from credited volume and clamps the Moscow renewal date", () => {
  expect(periodicContacts(9000, 10500, 0.25, 8250)).toBe(8625);
  expect(nextMonthlyBoundary(new Date("2026-01-30T21:15:00Z"))).toBe("2026-02-27T21:15:00.000Z");
});
