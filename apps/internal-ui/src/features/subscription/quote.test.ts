import { describe, expect, it } from "vitest";

import { historyFrom, nextMonthlyBoundary } from "./quote";

const PERIOD = { start: "2026-12-03T12:00:00Z", end: "2027-01-03T12:00:00Z" };

describe("historyFrom", () => {
  it("moves the floor back by the plan's history", () => {
    expect(historyFrom(PERIOD.end, 3)).toBe("2026-10-03T12:00:00.000Z");
    expect(historyFrom("not a date", 3)).toBeNull();
  });
});

it("clamps the Moscow renewal date", () => {
  expect(nextMonthlyBoundary(new Date("2026-01-30T21:15:00Z"))).toBe("2026-02-27T21:15:00.000Z");
});
