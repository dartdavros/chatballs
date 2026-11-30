import { describe, expect, it } from "vitest";

import type { PortalCategory } from "./model";
import { linkOnlySectionIds, materialVisibility } from "./visibility";

function section(id: number, parentId: number | null, linkOnly = false): PortalCategory {
  return { id, parentId, linkOnly, slug: String(id), name: "", description: "", sortOrder: 0, articleCount: 0 };
}

describe("portal visibility indicators", () => {
  it("marks descendants of a link-only section without marking siblings", () => {
    const sections = [section(4, 2), section(1, null), section(2, 1, true), section(3, 1), section(5, 4)];
    expect(linkOnlySectionIds(sections)).toEqual(new Set([2, 4, 5]));
  });

  it("shows hidden even for link-only content until it is published", () => {
    expect(materialVisibility(false, true)).toBe("hidden");
    expect(materialVisibility(false, false)).toBe("hidden");
    expect(materialVisibility(true, true)).toBe("link-only");
    expect(materialVisibility(true, false)).toBe("visible");
  });
});
