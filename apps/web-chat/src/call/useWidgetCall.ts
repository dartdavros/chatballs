import { useEffect, useRef, useState } from "react";
import { endCall, declineWebchatCall, openWebchatCall, requestWebchatCall, type CallBootstrap, type CallInfo, type CallKind, type WidgetFeatures } from "../api";
import { useCallTab } from "@chatballs/ui";
import { t } from "../i18n";

export function useWidgetCall(token: string | null, accepted: boolean, features: WidgetFeatures | undefined,
  hostOrigin: string, stopMedia: () => void) {
  const [call, setCall] = useState<CallInfo | null>(null);
  const [callPanel, setCallPanel] = useState<{ kind: CallKind; bootstrap?: CallBootstrap; error?: string; resume?: boolean } | null>(null);
  const tab = useCallTab("CUSTOMER");
  const generation = useRef(0);
  const callOpening = useRef(false);
  const dismissPending = useRef(false);
  const openedCallId = useRef("");
  useEffect(() => {
    if (!call || !tab.owns(call.callId) || callPanel || openedCallId.current === call.callId) return;
    const mayResume = ["ACCEPTED", "CONNECTING", "ACTIVE"].includes(call.status);
    if (mayResume || (call.initiatorSide === "CUSTOMER" && ["REQUESTED", "RINGING"].includes(call.status))) {
      void showCall(call.kind, true, true);
    }
  }, [accepted, token, call, callPanel]);

  async function showCall(kind: CallKind, incoming = false, restore = false) {
    if (!token || !accepted || callOpening.current || callPanel) return;
    if (!incoming && !features?.[kind === "AUDIO" ? "audioCalls" : "videoCalls"]) return;
    const request = generation.current;
    callOpening.current = true;
    dismissPending.current = false;
    stopMedia();
    if (!restore) setCallPanel({ kind });
    try {
      const bootstrap = incoming ? await openWebchatCall(token) : await requestWebchatCall(token, kind, hostOrigin);
      if (!bootstrap) throw new Error(t("call.invite_stale"));
      if (generation.current !== request) return;
      if (!await tab.acquire(bootstrap.call.callId, restore)) {
        if (!restore) throw new Error(t("call.invite_stale"));
        return;
      }
      if (generation.current !== request) { tab.forget(); return; }
      openedCallId.current = bootstrap.call.callId;
      if (dismissPending.current) {
        if (!incoming) await endCall(bootstrap.accessToken);
        tab.forget();
        setCallPanel(null);
        return;
      }
      setCall(null);
      setCallPanel({ kind, bootstrap, resume: restore && ["ACCEPTED", "CONNECTING", "ACTIVE"].includes(bootstrap.call.status) });
    } catch (error) {
      if (!restore && request === generation.current) setCallPanel({ kind, error: error instanceof Error ? error.message : t("call.could_not_connect") });
    } finally {
      callOpening.current = false;
    }
  }

  async function declineCallInvite() {
    if (!token) return;
    await declineWebchatCall(token).catch(() => undefined);
    setCall(null);
  }

  function observeCall(next?: CallInfo | null) {
    setCall(next?.callId === openedCallId.current ? null : next ?? null);
  }
  function reset() { generation.current++; tab.forget(); setCall(null); setCallPanel(null); openedCallId.current = ""; }
  return { call, callPanel, showCall, declineCallInvite, observeCall, reset,
    closeCall: () => { if (callOpening.current) dismissPending.current = true; else tab.forget(); setCallPanel(null); } };
}
