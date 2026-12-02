// Видеозвонок (клиент): видео-сцена страницы /calls/<invite>. Не делает bootstrap
// (он выполнен в CallApp) — переиспользует загруженные call/accessToken/iceServers,
// держит свой видео-RTC и поллинг состояния до терминала.

import { CallView, useCallRtcSession, useLoopingAudio } from "@chatballs/ui";
import { useCallback, useEffect, useMemo, useState } from "react";

import { acceptCall, declineCall, endCall, fetchCallState, type CallInfo } from "../api";
import { buildCallViewStatus, callViewSubtitle, isTerminalCall, resolveCallViewMode } from "./model";
import { useConnectionTimer } from "./useConnectionTimer";
import { t } from "../i18n";

type Props = {
  call: CallInfo | null;
  accessToken: string;
  iceServers: RTCIceServer[];
  loading: boolean;
  invalid: boolean;
  onCall: (call: CallInfo) => void;
  onClose?: () => void;
  finish?: typeof endCall;
  bootstrapError?: string;
  resume?: boolean;
};

export function VideoCallStage({ call, accessToken, iceServers, loading, invalid, onCall, onClose, bootstrapError, resume, finish = endCall }: Props) {
  const [started, setStarted] = useState(false);
  const [joining, setJoining] = useState(false);
  const [errorText, setErrorText] = useState("");
  const outgoing = call?.initiatorSide === "CUSTOMER";

  const rtc = useCallRtcSession({
    resetKey: call?.callId ?? "",
    previewEnabled: Boolean(call && accessToken && !["REQUESTED", "RINGING"].includes(call.status) && !isTerminalCall(call.status) && !started),
    accessToken,
    side: "CUSTOMER",
    iceServers,
    onCallState: (state) => { if (call) onCall({ ...call, ...state }); },
  });
  const close = useCallback(async () => {
    rtc.stop();
    if (onClose) {
      if (accessToken && call && !isTerminalCall(call.status)) void finish(accessToken).catch(() => undefined);
      onClose();
      return;
    }
    if (accessToken && call && !isTerminalCall(call.status) && call.status !== "REQUESTED" && call.status !== "RINGING") {
      try { onCall(await finish(accessToken)); }
      catch { /* Local media is already stopped. */ }
    }
    if (history.length > 1) history.back(); else window.close();
  }, [accessToken, call, onCall, onClose, rtc.stop, finish]);

  // Поллинг состояния до терминала.
  useEffect(() => {
    if (!accessToken || !call || isTerminalCall(call.status)) return;
    const timer = setInterval(async () => {
      const result = await fetchCallState(accessToken).catch(() => null);
      if (result) onCall(result.call);
    }, 2000);
    return () => clearInterval(timer);
  }, [accessToken, call?.status, onCall]);

  useEffect(() => {
    if (isTerminalCall(call?.status)) rtc.stop();
  }, [call?.status, rtc.stop]);
  useEffect(() => {
    if ((!outgoing && !resume) || !accessToken || started || !["ACCEPTED", "CONNECTING", "ACTIVE"].includes(call?.status ?? "")) return;
    setStarted(true);
    void rtc.start();
  }, [outgoing, resume, accessToken, started, call?.status, rtc.start]);

  async function join() {
    if (!accessToken || joining) return;
    setJoining(true);
    setErrorText("");
    try {
      const stream = await rtc.prepare();
      if (!stream) return;
      if (call?.status === "REQUESTED" || call?.status === "RINGING") {
        onCall(await acceptCall(accessToken));
      }
      setStarted(true);
      await rtc.start();
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : t("call.could_not_accept"));
    } finally {
      setJoining(false);
    }
  }

  async function cancelPrecall() {
    if (!accessToken) return;
    setErrorText("");
    try {
      const ended = !outgoing && (call?.status === "REQUESTED" || call?.status === "RINGING")
        ? await declineCall(accessToken)
        : await finish(accessToken);
      onCall(ended);
      rtc.stop();
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : t("call.could_not_end"));
    }
  }

  async function end() {
    if (!accessToken) return;
    rtc.stop();
    try { onCall(await finish(accessToken)); }
    catch (error) { setErrorText(error instanceof Error ? error.message : t("call.could_not_end")); }
    finally { rtc.stop(); }
  }

  const issue = bootstrapError || errorText;
  const mode = resolveCallViewMode({ loading, invalid, call, started, connection: rtc.connectionPhase, mediaIssue: rtc.mediaIssue, errorText: issue });
  useLoopingAudio("/chat/audio/ringtone.mp3", !outgoing && !started && (call?.status === "REQUESTED" || call?.status === "RINGING"));
  const status = useMemo(
    () => buildCallViewStatus({ loading, invalid, call, connection: rtc.connectionPhase, mediaIssue: rtc.mediaIssue, errorText: issue, close: () => void close(), retry: rtc.restart, prepare: rtc.prepare, join: () => void join() }),
    [loading, invalid, call, joining, rtc.connectionPhase, rtc.mediaIssue, issue, close, rtc.restart, rtc.prepare],
  );
  const elapsed = useConnectionTimer(rtc.connectionPhase === "connected");
  const peerName = call?.staffName || t("call.operator");
  const initials = peerName.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase() || t("call.operator_initials");
  const mediaCaption = rtc.mediaIssue === "devices" ? t("call.no_camera_mic_access") : rtc.mediaIssue === "video" ? t("call.camera_unavailable") : t("call.camera_off");

  return (
    <main className="public-call-page">
      <CallView
        mode={mode}
        peerName={peerName}
        peerInitials={initials}
        subtitle={callViewSubtitle(mode, status)}
        localStream={rtc.localStream}
        remoteStream={rtc.remoteStream}
        micOn={rtc.micOn}
        camOn={rtc.camOn}
        remoteMicOn={rtc.remoteMicOn}
        remoteCamOn={rtc.remoteCamOn}
        mediaCaption={mediaCaption}
        elapsedSeconds={elapsed}
        status={status}
        joining={joining || rtc.preparing}
        cancelLabel={outgoing ? undefined : t("call.decline")}
        onToggleMic={rtc.toggleMic}
        onToggleCam={rtc.toggleCam}
        onJoin={() => void join()}
        onCancel={() => void cancelPrecall()}
        onEnd={() => void end()}
        onClose={() => void close()}
      />
    </main>
  );
}
