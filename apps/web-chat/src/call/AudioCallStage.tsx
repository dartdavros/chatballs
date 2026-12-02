// Аудиозвонок (клиент): audio-сцена страницы /calls/<invite>. Не делает bootstrap
// (он выполнен в CallApp) — переиспользует загруженные call/accessToken/iceServers,
// держит свой аудио-RTC (videoEnabled:false) и поллинг состояния до терминала.

import { AudioCallView, type AudioCallMode, type AudioCallStatus, useCallRtcSession, useLoopingAudio } from "@chatballs/ui";
import { useCallback, useEffect, useMemo, useState } from "react";

import { acceptCall, declineCall, endCall, fetchCallState, type CallInfo } from "../api";
import { audioCallStatusLabel, buildAudioCallViewStatus, isTerminalCall, resolveAudioCallViewMode } from "./model";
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

export function AudioCallStage({ call, accessToken, iceServers, loading, invalid, onCall, onClose, bootstrapError, resume, finish = endCall }: Props) {
  const [started, setStarted] = useState(false);
  const [joining, setJoining] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [errorText, setErrorText] = useState("");
  const outgoing = call?.initiatorSide === "CUSTOMER";

  const rtc = useCallRtcSession({
    resetKey: call?.callId ?? "",
    previewEnabled: false,
    accessToken,
    side: "CUSTOMER",
    iceServers,
    videoEnabled: false,
    onCallState: (state) => { if (call) onCall({ ...call, ...state }); },
  });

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

  const onCancel = useCallback(async () => {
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
  }, [accessToken, call?.status, onCall, outgoing, rtc.stop, finish]);

  const onEnd = useCallback(async () => {
    if (!accessToken) return;
    rtc.stop();
    try {
      onCall(await finish(accessToken));
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : t("call.could_not_end"));
    } finally {
      rtc.stop();
    }
  }, [accessToken, onCall, rtc.stop, finish]);

  useEffect(() => {
    if ((!outgoing && !resume) || started || !["ACCEPTED", "CONNECTING", "ACTIVE"].includes(call?.status ?? "")) return;
    setStarted(true);
    void rtc.start();
  }, [outgoing, resume, started, call?.status, rtc.start]);
  const issue = bootstrapError || errorText;
  const mode: AudioCallMode = resolveAudioCallViewMode({ loading, invalid, call, started, connection: rtc.connectionPhase, mediaIssue: rtc.mediaIssue, errorText: issue });
  useLoopingAudio("/chat/audio/ringtone.mp3", !outgoing && !started && (call?.status === "REQUESTED" || call?.status === "RINGING"));
  const status: AudioCallStatus | undefined = useMemo(
    () => buildAudioCallViewStatus({ loading, invalid, call, connection: rtc.connectionPhase, mediaIssue: rtc.mediaIssue, errorText: issue, close }),
    [loading, invalid, call, rtc.connectionPhase, rtc.mediaIssue, issue, close],
  );
  // «Повторить» на статус-экране: при проблеме с микрофоном/браузером — перепроверка
  // устройств, при сорвавшемся соединении — рестарт RTC (раньше и там, и там звался
  // prepare, и кнопка на упавшем соединении ничего не чинила).
  const onRetry = useCallback(() => {
    setErrorText("");
    if (rtc.mediaIssue === "devices" || rtc.mediaIssue === "unsupported") {
      void rtc.prepare().then((stream) => { if (stream && outgoing && started) void rtc.start(); });
    }
    else void rtc.restart();
  }, [outgoing, started, rtc.mediaIssue, rtc.prepare, rtc.restart, rtc.start]);

  const elapsed = useConnectionTimer(rtc.connectionPhase === "connected");
  const peerName = call?.staffName || t("call.operator");
  const initials = peerName.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase() || t("call.operator_initials");

  return (
    <main className="public-call-page is-audio">
      <AudioCallView
        mode={mode}
        status={status}
        peerName={peerName}
        peerInitials={initials}
        micOn={rtc.micOn}
        speakerOn={speakerOn}
        remoteStream={rtc.remoteStream}
        remoteMicOn={rtc.remoteMicOn}
        elapsedSeconds={elapsed}
        durationSeconds={call?.durationSeconds ?? null}
        mediaIssue={rtc.mediaIssue}
        statusLabel={audioCallStatusLabel(mode, status)}
        subCaption={mode === "active" ? (rtc.micOn ? t("call.speak") : t("call.mic_off")) : undefined}
        onToggleMic={rtc.toggleMic}
        onToggleSpeaker={() => setSpeakerOn((current) => !current)}
        onAccept={() => void join()}
        onDecline={() => void onCancel()}
        onCancel={() => void onCancel()}
        onEnd={() => void onEnd()}
        onClose={() => void close()}
        onRetry={onRetry}
      />
    </main>
  );
}
