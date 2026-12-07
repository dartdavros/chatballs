import { describe, expect, it } from "vitest";

import type { SeatOccupant } from "../../types";
import { freeSeats, keptIds, keptNames, releasedOccupants, toggleSeat } from "./keptSeats";

function occupant(membershipId: number, name: string, status: SeatOccupant["status"] = "active"): SeatOccupant {
  return { membership_id: membershipId, name, role: "EMPLOYEE", status };
}

const PEOPLE = [occupant(11, "Дмитрий Орлов"), occupant(12, "Сергей Крылов"),
  occupant(13, "Ольга Титова", "invited"), occupant(14, "Павел Зайцев", "blocked")];

describe("keptIds", () => {
  it("keeps the list order and drops unknown memberships", () => {
    expect(keptIds(PEOPLE, [14, 11, 99])).toEqual([11, 14]);
  });
});

describe("releasedOccupants", () => {
  it("names everyone losing a seat", () => {
    expect(releasedOccupants(PEOPLE, [11]).map((person) => person.name))
      .toEqual(["Сергей Крылов", "Ольга Титова", "Павел Зайцев"]);
  });
});

describe("toggleSeat", () => {
  it("adds a seat while the new count allows it and removes it back", () => {
    expect(toggleSeat(PEOPLE, 3, [11], 12)).toEqual([11, 12]);
    expect(toggleSeat(PEOPLE, 3, [11, 12], 12)).toEqual([11]);
  });

  it("refuses a seat beyond the new count", () => {
    expect(toggleSeat(PEOPLE, 2, [11, 12], 13)).toEqual([11, 12]);
  });

  it("allows releasing a seat when the choice is over the limit", () => {
    expect(toggleSeat(PEOPLE, 2, [11, 12, 13], 12)).toEqual([11, 13]);
  });
});

describe("freeSeats", () => {
  it("counts the seats nobody keeps", () => {
    expect(freeSeats(3, 2)).toBe(1);
    expect(freeSeats(3, 4)).toBe(0);
  });
});

describe("keptNames", () => {
  it("resolves the chosen memberships and reports an unset choice", () => {
    expect(keptNames(PEOPLE, [12, 13])).toEqual(["Сергей Крылов", "Ольга Титова"]);
    expect(keptNames(PEOPLE, [])).toEqual([]);
    expect(keptNames(PEOPLE, null)).toBeNull();
  });
});
