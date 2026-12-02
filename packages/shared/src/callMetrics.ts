export async function reportCallMetrics(pc: RTCPeerConnection, publish: (metrics: Record<string, unknown>) => void) {
  try {
    const stats = await pc.getStats();
    const get = (id: unknown): Record<string, unknown> | undefined =>
      typeof id === "string" ? (stats.get(id) as Record<string, unknown> | undefined) : undefined;
    let selectedId = "";
    let pair: Record<string, unknown> | null = null;
    stats.forEach((report) => {
      const entry = report as Record<string, unknown>;
      if (entry.type === "transport" && typeof entry.selectedCandidatePairId === "string") {
        selectedId = entry.selectedCandidatePairId;
      }
    });
    stats.forEach((report) => {
      const entry = report as Record<string, unknown>;
      if (entry.type !== "candidate-pair") return;
      if (entry.id === selectedId || (!pair && entry.nominated === true && entry.state === "succeeded")) {
        pair = entry;
      }
    });
    const selected = pair as Record<string, unknown> | null;
    if (!selected) return;
    const candidateType = (id: unknown): string => {
      const type = get(id)?.candidateType;
      return typeof type === "string" ? type : "";
    };
    const rtt = selected.currentRoundTripTime;
    publish({
      type: "participant.metrics",
      localCandidateType: candidateType(selected.localCandidateId),
      remoteCandidateType: candidateType(selected.remoteCandidateId),
      roundTripMs: typeof rtt === "number" ? Math.round(rtt * 1000) : null,
    });
  } catch {
    /* getStats недоступен/прерван — метрики необязательны */
  }
}
