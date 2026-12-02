// Видеозвонок (оператор): antd Modal + CallView. Путь видео не меняется — вынесен
// из CallOverlay при добавлении аудиозвонка, чтобы CallOverlay остался тонким
// диспетчером по call.kind (NO GOD / separation of concerns).

import { CallView, isTerminalCallStatus, useCallRtcSession, useLoopingAudio } from "@chatballs/ui";
import { Modal } from "antd";
import { useEffect } from "react";

import { useCallElapsed } from "./useCallElapsed";
import { providerMeta } from "../../shared/providers";
import { endCallByAccess, type ApiCall } from "./model";
import { TERMINAL, buildStatus, resolveMode, subtitleFor, type Props } from "./videoCallPresentation";
import "./call.css";
import { t } from "../../i18n";

export function VideoCallOverlay(props: Props) {
  const call = props.call;
  const rtc = useCallRtcSession({
    resetKey: call?.id ?? "",
    previewEnabled: props.open && call?.status === "ACCEPTED",
    accessToken: props.access?.accessToken ?? "",
    side: "STAFF",
    iceServers: props.access?.iceServers ?? [],
    onCallState: (state) => {
      if (call) props.onCallChange({ ...call, status: state.status as ApiCall["status"], endedBy: state.endedBy ?? null, durationSeconds: state.durationSeconds ?? null });
    },
  });
  const elapsed = useCallElapsed(call?.connectedAt ?? null, call?.status === "ACTIVE");
  const mode = resolveMode(call, props.errorText, rtc.connectionPhase, rtc.mediaIssue);

  // Камеру и микрофон держим только пока оверлей открыт и звонок не завершён.
  // Терминал приходит и поллингом состояния, а не только по RTC-сокету: до
  // «Присоединиться» сокета ещё нет, и без явной остановки камера оператора
  // продолжала гореть после отбоя клиента.
  useEffect(() => {
    if (!props.open || isTerminalCallStatus(call?.status)) rtc.stop();
  }, [props.open, call?.status, rtc.stop]);
  const incoming = call?.initiatorSide === "CUSTOMER" && call.status === "RINGING";
  useEffect(() => {
    if (props.resume && props.open && props.access && rtc.connectionPhase === "idle" && call
      && !TERMINAL[call.status]) void rtc.start();
  }, [props.resume, props.open, props.access, call?.status, rtc.connectionPhase, rtc.start]);
  useLoopingAudio("/audio/ringtone.mp3", props.open && (mode === "ringing" || incoming), 0.5);
  async function join() {
    if (incoming && !(await props.onAnswer?.())) return;
    await rtc.start();
  }
  // Без useMemo: `props` — новый объект на каждом рендере, поэтому обёртка всё
  // равно пересчитывалась каждый раз, а идентичность результата никому не нужна
  // (CallView не мемоизирован). Как в AudioCallOverlay — считаем на месте.
  const status = buildStatus(props, rtc.connectionPhase, rtc.mediaIssue, rtc.restart, rtc.prepare, join);

  if (!props.dialog) return null;
  const channel = providerMeta[props.dialog.channel];
  const subtitle = subtitleFor(mode, call, status);
  const mediaCaption = rtc.mediaIssue === "devices" ? t("conversations.no_access_camera_microphone") : rtc.mediaIssue === "video" ? t("conversations.camera_unavailable") : t("conversations.camera_off");
  // «Завершить» обязано сработать всегда: нет токена доступа или запрос не
  // прошёл — звонок заканчивается вторым путём, по сессии оператора.
  const finish = async () => {
    if (!call) return;
    // Звонок уже закончил кто-то другой — завершать нечего, окно закрывается.
    if (TERMINAL[call.status]) {
      rtc.stop();
      props.onClose();
      return;
    }
    rtc.stop();
    const token = props.access?.accessToken;
    try {
      if (token) props.onCallChange({ ...call, ...await endCallByAccess(token) });
      else props.onCancel();
    } catch {
      props.onCancel();
    } finally {
      rtc.stop();
    }
  };
  const endAndClose = async () => {
    if (mode === "active" || mode === "reconnecting" || mode === "connecting" || mode === "precall") await finish();
    props.onClose();
  };

  return (
    <Modal open={props.open} onCancel={() => void endAndClose()} footer={null} closable={false}
      width="var(--operator-call-width, 428px)" centered className="call-modal" destroyOnHidden>
      <CallView
        mode={mode}
        peerName={props.dialog.name}
        peerInitials={props.dialog.initials}
        peerAvatarColor={props.dialog.avatarBg}
        subtitle={subtitle}
        channelBadge={<em className="call-channel" style={{ background: channel.bg, color: channel.color }}>{channel.label}</em>}
        localStream={rtc.localStream}
        remoteStream={rtc.remoteStream}
        micOn={rtc.micOn}
        camOn={rtc.camOn}
        remoteMicOn={rtc.remoteMicOn}
        remoteCamOn={rtc.remoteCamOn}
        mediaCaption={mediaCaption}
        elapsedSeconds={elapsed}
        status={status}
        joining={rtc.preparing || rtc.connectionPhase === "connecting"}
        onToggleMic={rtc.toggleMic}
        onToggleCam={rtc.toggleCam}
        onJoin={() => void join()}
        onCancel={mode === "ringing" || incoming ? props.onCancel : () => void endAndClose()}
        onEnd={() => void finish()}
        onClose={() => void endAndClose()}
      />
    </Modal>
  );
}
