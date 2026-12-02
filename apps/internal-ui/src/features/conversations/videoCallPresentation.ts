import type { CallViewMode, CallViewStatus } from "@chatballs/ui";
import type { ApiCall, CallAccess } from "./model";
import type { ConversationListItem } from "./types";
import { t } from "../../i18n";

export const TERMINAL: Record<string, { icon: CallViewStatus["icon"]; title: string; caption: (name: string) => string; tone: "neutral" | "error" | "warn"; retry?: string }> = {
  DECLINED: { icon: "declined", title: t("conversations.call_declined"), caption: (name) => t("conversations.call_declined_by", { name }), tone: "neutral", retry: t("conversations.call_again") },
  MISSED: { icon: "missed", title: t("conversations.missed_call"), caption: (name) => t("conversations.call_unanswered_by", { name }), tone: "warn", retry: t("conversations.call_back") },
  EXPIRED: { icon: "clock", title: t("conversations.wait_timed_out"), caption: () => t("conversations.nobody_answered_time_try_calling"), tone: "warn", retry: t("conversations.call_again") },
  CANCELLED: { icon: "declined", title: t("conversations.call_cancelled"), caption: () => t("conversations.invitation_was_cancelled"), tone: "neutral" },
  FAILED: { icon: "alert", title: t("conversations.could_not_connect"), caption: () => t("conversations.check_internet_connection_try_again"), tone: "error", retry: t("common.try_again") },
  ENDED: { icon: "declined", title: t("conversations.call_ended"), caption: () => t("conversations.conversation_has_ended"), tone: "neutral" },
};

export type Props = {
  open: boolean;
  dialog: ConversationListItem | null;
  call: ApiCall | null;
  requestedKind?: ApiCall["kind"] | null;
  access: CallAccess | null;
  resume?: boolean;
  errorText: string;
  onCallChange: (call: ApiCall) => void;
  onCancel: () => void;
  onRetry: () => void;
  onAnswer?: () => Promise<boolean>;
  onClose: () => void;
};

export function resolveMode(call: ApiCall | null, errorText: string, connection: string, mediaIssue: string): CallViewMode {
  if (errorText || !call || TERMINAL[call.status] || connection === "failed" || mediaIssue === "devices" || mediaIssue === "unsupported") return "status";
  if (call.status === "REQUESTED" || call.status === "RINGING") return call.initiatorSide === "CUSTOMER" ? "incoming" : "ringing";
  if (call.status === "ACCEPTED" && connection === "idle") return "precall";
  if (connection === "reconnecting") return "reconnecting";
  if (call.status === "ACTIVE" || connection === "connected") return "active";
  return "connecting";
}

export function buildStatus(props: Props, connection: string, mediaIssue: string, onReconnect: () => void, onPrepare: () => void, onJoin: () => void): CallViewStatus | undefined {
  if (props.errorText) return {
    icon: "alert", tone: "error", title: t("conversations.could_not_request_call"), caption: props.errorText,
    actions: props.call?.initiatorSide === "CUSTOMER" && props.call.status === "RINGING"
      ? [{ label: t("common.try_again"), kind: "primary", onClick: onJoin }] : undefined,
  };
  if (mediaIssue === "unsupported") return { icon: "unsupported", tone: "error", title: t("conversations.video_calls_not_supported"), caption: t("conversations.update_browser_or_open_link") };
  if (mediaIssue === "devices") return {
    icon: "alert",
    tone: "error",
    title: t("conversations.no_access_camera_microphone"),
    caption: t("conversations.allow_device_access_browser_settings"),
    actions: [
      { label: t("conversations.check_again"), kind: "primary", onClick: onPrepare },
      { label: t("conversations.without_video"), kind: "secondary", onClick: onJoin },
    ],
  };
  if (connection === "failed") return {
    icon: "alert",
    tone: "error",
    title: t("conversations.could_not_connect"),
    caption: t("conversations.check_internet_connection_try_again"),
    actions: [{ label: t("common.try_again"), kind: "primary", onClick: onReconnect }],
  };
  if (!props.call) return undefined;
  if (props.call.status === "ACCEPTED" || props.call.status === "CONNECTING") return { icon: "spinner", tone: "neutral", title: t("conversations.connecting_call"), caption: t("conversations.establishing_secure_connection") };
  const terminal = TERMINAL[props.call.status];
  if (!terminal) return undefined;
  const duration = props.call.status === "ENDED" && props.call.durationSeconds != null ? `${t("time.duration_is", { duration: formatDuration(props.call.durationSeconds) })} ` : "";
  return {
    icon: terminal.icon,
    tone: terminal.tone,
    title: terminal.title,
    caption: `${duration}${terminal.caption(props.dialog?.name ?? t("conversations.customer"))}`,
    actions: [
      ...(terminal.retry ? [{ label: terminal.retry, kind: "primary" as const, onClick: props.onRetry }] : []),
      { label: t("common.close"), kind: "secondary" as const, onClick: props.onClose },
    ],
  };
}

export function subtitleFor(mode: CallViewMode, call: ApiCall | null, status?: CallViewStatus) {
  if (mode === "incoming") return t("conversations.incoming_call");
  if (mode === "ringing") return call?.status === "REQUESTED" ? t("conversations.sending_invitation") : t("conversations.waiting_answer");
  if (mode === "precall") return t("conversations.check_camera_microphone");
  if (mode === "active") return t("conversations.active_call");
  if (mode === "reconnecting") return t("conversations.reconnecting");
  return status?.title ?? t("conversations.connecting");
}

function formatDuration(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
