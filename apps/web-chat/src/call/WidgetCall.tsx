import { useEffect, useState } from "react";
import { endCall, openWebchatCall, type CallBootstrap, type CallKind } from "../api";
import { AudioCallStage } from "./AudioCallStage";
import { VideoCallStage } from "./VideoCallStage";
import { useCallOrientation } from "./useCallOrientation";
import "./widget-call.css";

type Props = { sessionToken: string | null; kind: CallKind; bootstrap?: CallBootstrap; error?: string; resume?: boolean; onClose: () => void };

export function WidgetCall({ sessionToken, kind, bootstrap, error, resume, onClose }: Props) {
  const [call, setCall] = useState(bootstrap?.call ?? null);
  const landscape = useCallOrientation(kind === "VIDEO");
  useEffect(() => { if (bootstrap) setCall(bootstrap.call); }, [bootstrap]);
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
    <div className="cb-widget-call" data-landscape={landscape}>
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
