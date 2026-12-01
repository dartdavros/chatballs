import { useEffect, useState } from "react";
import type { CallBootstrap, CallKind } from "../api";
import { AudioCallStage } from "./AudioCallStage";
import { VideoCallStage } from "./VideoCallStage";
import { useCallOrientation } from "./useCallOrientation";
import "./widget-call.css";

type Props = { kind: CallKind; bootstrap?: CallBootstrap; error?: string; resume?: boolean; onClose: () => void };

export function WidgetCall({ kind, bootstrap, error, resume, onClose }: Props) {
  const [call, setCall] = useState(bootstrap?.call ?? null);
  const landscape = useCallOrientation(kind === "VIDEO");
  useEffect(() => { if (bootstrap) setCall(bootstrap.call); }, [bootstrap]);
  const Stage = kind === "VIDEO" ? VideoCallStage : AudioCallStage;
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
        bootstrapError={error}
        resume={resume}
      />
    </div>
  );
}
