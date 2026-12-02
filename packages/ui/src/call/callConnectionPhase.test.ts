import { describe, expect, it, vi } from "vitest";
import { trackCallConnection } from "./callConnectionPhase";

describe("visible call connection phase", () => {
  it("keeps initial negotiation distinct from loss and recovery of a live call", () => {
    const report = vi.fn();
    const update = trackCallConnection(report);
    update("reconnecting");
    update("connected");
    update("reconnecting");
    update("connected");
    expect(report.mock.calls.flat()).toEqual(["connecting", "connected", "reconnecting", "connected"]);
  });

  it("starts fresh for another session and reports an actual startup failure", () => {
    const report = vi.fn();
    trackCallConnection(report)("connected");
    const nextCall = trackCallConnection(report);
    nextCall("reconnecting");
    nextCall("failed");
    expect(report.mock.calls.flat()).toEqual(["connected", "connecting", "failed"]);
  });
});
