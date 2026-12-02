import type { RtcConnectionPhase } from "@chatballs/shared";

/** Map transport events to the visible phase for one RTC session. */
export function trackCallConnection(report: (phase: RtcConnectionPhase) => void) {
  let hasConnected = false;
  return (phase: RtcConnectionPhase) => {
    if (phase === "connected") hasConnected = true;
    report(phase === "reconnecting" && !hasConnected ? "connecting" : phase);
  };
}
