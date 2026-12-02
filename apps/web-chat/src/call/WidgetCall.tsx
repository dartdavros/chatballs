import { useEffect, useState } from "react";
import { endCall, openWebchatCall, type CallBootstrap, type CallInfo, type CallKind } from "../api";
import { AudioCallStage } from "./AudioCallStage";
import { VideoCallStage } from "./VideoCallStage";
import "./widget-call.css";

type Props = { sessionToken: string | null; kind: CallKind; bootstrap?: CallBootstrap; error?: string; resume?: boolean; onClose: () => void };

export function WidgetCall({ sessionToken, kind, bootstrap, error, resume, onClose }: Props) {
  const [updatedCall, setCall] = useState<CallInfo | null>(null);
  const call = updatedCall && updatedCall.callId === bootstrap?.call.callId ? updatedCall : bootstrap?.call ?? null;
  useEffect(() => {
    if (kind !== "VIDEO" || window.parent === window) return;
    const notifyHost = (active: boolean) => window.parent.postMessage({ type: "chatballs-video-layout", active }, "*");
    notifyHost(true);
    return () => notifyHost(false);
  }, [kind]);
  const Stage = kind === "VIDEO" ? VideoCallStage : AudioCallStage;
  async function finish(token: string) {
    try { return await endCall(token); }
    catch (problem) {
      if (!sessionToken || !call) throw problem;
      const fresh = await openWebchatCall(sessionToken);
      if (fresh?.call.callId !== call.callId) throw problem;
      return endCall(fresh.accessToken);
    }
  }

  return (
    <div className="cb-widget-call">
      <Stage
        call={call}
        accessToken={bootstrap?.accessToken ?? ""}
        iceServers={bootstrap?.iceServers ?? []}
        loading={!bootstrap && !error}
        invalid={false}
        onCall={setCall}
        onClose={onClose}
        finish={finish}
        bootstrapError={error}
        resume={resume}
      />
    </div>
  );
}
