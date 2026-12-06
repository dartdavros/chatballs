import type { WidgetAppearance } from "./widgetAppearance";
import type { MessageQuote } from "@chatballs/ui";
import type { MessagePresentation, WebSpeechCapabilities } from "@chatballs/contracts";
import type { FieldSchema, PreChatConfig } from "./preChatModel";

import { t } from "./i18n";

const API = "/api/v1/webchat";

export type WidgetCallFeatures = { audioCalls: boolean; videoCalls: boolean };
export type WidgetFeatures = WidgetCallFeatures & { voiceMessages: boolean };
export type IncomingUnavailableReason = "incoming_limit" | "terms_pending";

export type WebConfig = {
  autonomous?: boolean;
  // Язык обвязки виджета: язык организации, на котором отвечают агент и
  // оператор. Пусто — язык решает браузер посетителя.
  language?: string;
  features?: WidgetFeatures;
  speech?: WebSpeechCapabilities;
  available: boolean;
  incomingUnavailableReason?: IncomingUnavailableReason | null;
  reason?: string;
  widgetKey?: string;
  title?: string;
  accent?: string;
  appearance?: WidgetAppearance;
  greeting?: string;
  hasAgentGreeting?: boolean;
  consent?: { text: string; version: string; disclosure?: string };
  quickReplies?: string[];
  fallback?: { label: string; url: string }[];
  fields?: FieldSchema[];
  preChat?: PreChatConfig;
  siteEvent?: import("@chatballs/contracts").PublicSiteEventRule | null;
  siteEvents?: import("@chatballs/contracts").PublicSiteEventRule[];
};

// kind: "" — текст, "contact_request" — виджет рисует форму телефона,
// "contact" — клиент поделился номером, "VOICE" — голосовое (см. hasAudio).
export type WebAttachment = { name: string; contentType: string; size: number; available: boolean };
export type WebMessage = MessagePresentation & { conversationId?: number | null; id: number; replyTo?: number; replyQuote?: MessageQuote; author: "client" | "ai" | "operator" | "system"; authorName?: string; hasAuthorAvatar?: boolean; systemEvent?: "specialist_joined" | ""; kind?: string; text: string; createdAt: string; durationSeconds?: number; hasAudio?: boolean; attachment?: WebAttachment; northWindRecommendations?: import("./north-wind/PickupRecommendations").PickupRecommendationSet; northWindDocument?: import("./north-wind/ChatProposalDocument").ChatProposal };

// Приглашение/состояние онлайн-звонка (SPEC-CHATBALLS-0013).
export type CallKind = "AUDIO" | "VIDEO";
export type CallInfo = {
  callId: string;
  status: string;
  kind: CallKind;
  initiatorSide?: "STAFF" | "CUSTOMER";
  expiresAt?: string;
  staffName?: string;
  endedBy?: string | null;
  durationSeconds?: number | null;
};

export function callKindOf(call: CallInfo | null | undefined): CallKind | null {
  return call?.kind === "AUDIO" || call?.kind === "VIDEO" ? call.kind : null;
}

export const isVideoCall = (call: CallInfo | null | undefined): boolean => callKindOf(call) === "VIDEO";

export type CallBootstrap = { call: CallInfo; accessToken: string; iceServers: RTCIceServer[] };
export type CallStateEnvelope = { call: CallInfo; iceServers: RTCIceServer[] };

// reset — диалог, который показывал виджет, удалили в рабочем месте: ленту
// надо начать с чистого листа, иначе клиент видит переписку, которой нет.
// thinking — агент уже считает ответ: он приходит не в том же запросе, что
// вопрос, и без этого признака клиент не понимал бы, ждать ему или нет.
export type Poll = { conversationId?: number | null; greeting?: string; playback?: { playbackAvailable: boolean; ttsRevision: string; consentCurrent?: boolean }; autonomous?: boolean; state: "ai" | "operator" | "waiting"; lifecycle: string; messages: WebMessage[]; ratingRequests?: import("./ratings/api").RatingRequest[]; call?: CallInfo | null; callFeatures?: WidgetCallFeatures; reset?: boolean; thinking?: boolean; siteEvent?: import("@chatballs/contracts").SiteEventState | null; incomingUnavailableReason?: IncomingUnavailableReason | null };

export type WidgetEntry = { widgetKey?: string; channel?: string; demoEntry?: string };

function entryQuery(entry: WidgetEntry): string {
  if (entry.widgetKey) return `widgetKey=${encodeURIComponent(entry.widgetKey)}`;
  return `channel=${encodeURIComponent(entry.channel ?? "")}`;
}

export async function getConfig(entry: WidgetEntry, hostOrigin: string): Promise<WebConfig> {
  const r = await fetch(`${API}/config/?${entryQuery(entry)}&hostOrigin=${encodeURIComponent(hostOrigin)}`);
  return r.json();
}

export type SiteFields = Record<string, string | number | boolean | null>;

export async function startSession(entry: WidgetEntry, hostOrigin: string, fields: SiteFields = {}, preChatFields?: SiteFields, consentVersion?: string): Promise<string | null> {
  const r = await fetch(`${API}/session/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...entry, hostOrigin, fields, preChatFields, consentVersion }),
  });
  if (!r.ok) return null;
  return (await r.json()).token as string;
}

export async function sendSiteFields(token: string, fields: SiteFields): Promise<boolean> {
  const r = await fetch(`${API}/fields/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ fields }),
  });
  return r.ok;
}

export class WidgetSendError extends Error {
  constructor(message: string, readonly invalidReply: boolean) { super(message); }
}

async function sent(response: Response): Promise<boolean> {
  if (response.ok) return true;
  const fields = await response.json().catch(() => ({}));
  const reason = fields?.replyTo ?? fields?.detail;
  const message = Array.isArray(reason) ? reason[0] : reason;
  throw new WidgetSendError(typeof message === "string" ? message : "", Boolean(fields?.replyTo));
}

export async function sendMessage(token: string, text: string, replyTo?: number, operationId?: string): Promise<boolean> {
  const r = await fetch(`${API}/messages/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ text, replyTo, operationId }),
  });
  return sent(r);
}

export async function sendVoice(token: string, audio: Blob, durationSeconds: number, hostOrigin = "", replyTo?: number, operationId?: string): Promise<boolean> {
  const body = new FormData();
  const type = (audio.type || "audio/webm").split(";")[0];
  body.append("audio", audio, `voice.${type.split("/")[1] || "webm"}`);
  body.append("duration", String(Math.round(durationSeconds)));
  body.append("hostOrigin", hostOrigin);
  if (replyTo !== undefined) body.append("replyTo", String(replyTo));
  if (operationId) body.append("operationId", operationId);
  const r = await fetch(`${API}/messages/`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body });
  return sent(r);
}

export const MAX_FILE_BYTES = 20 * 1024 * 1024;

// Файл или фото из виджета: multipart file + подпись text.
export async function sendFile(token: string, file: File, caption: string, replyTo?: number, operationId?: string): Promise<boolean> {
  const body = new FormData();
  body.append("file", file, file.name);
  if (caption) body.append("text", caption);
  if (replyTo !== undefined) body.append("replyTo", String(replyTo));
  if (operationId) body.append("operationId", operationId);
  const r = await fetch(`${API}/messages/`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body });
  return sent(r);
}

// URL вложения: <img src>/<a href> не умеют заголовки — токен идёт параметром.
export function attachmentUrl(token: string, messageId: number, inline = false): string {
  return `${API}/messages/${messageId}/attachment/?token=${encodeURIComponent(token)}${inline ? "&inline" : ""}`;
}

// Фото автора доступно только по токену сессии и видимому сообщению.
export function authorAvatarUrl(token: string, messageId: number): string {
  return `${API}/messages/${messageId}/author-avatar/?token=${encodeURIComponent(token)}`;
}

// URL аудио голосового: <audio src> не умеет заголовки — токен идёт параметром.
export function voiceAudioUrl(token: string, messageId: number): string {
  return `${API}/messages/${messageId}/audio/?token=${encodeURIComponent(token)}`;
}

export async function sendContact(token: string, phone: string): Promise<boolean> {
  const r = await fetch(`${API}/contact/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ phone }),
  });
  return r.ok;
}

// Сессия виджета живёт, пока ей пользуются; после долгого простоя сервер её
// не признаёт, и виджету надо не «зависнуть», а предложить начать заново.
export class SessionExpired extends Error {}

export async function poll(token: string, since: number): Promise<Poll> {
  const r = await fetch(`${API}/messages/?since=${since}`, { headers: { Authorization: `Bearer ${token}` } });
  // 401 (сессии нет) и 429 (лимит) отвечают {"detail": ...}, а не лентой:
  // без этой проверки тело уходило бы в ingestPoll как пустой Poll.
  if (r.status === 401) throw new SessionExpired("webchat session is gone");
  if (!r.ok) throw new Error(`poll failed: ${r.status}`);
  return r.json();
}

// --- Онлайн-звонки (SPEC-CHATBALLS-0013): доставка приглашения и клиентские действия ---

const CALLS_API = "/api/v1/calls";

// Виджет: получить call access token по session token (переход на страницу звонка).
export async function openWebchatCall(sessionToken: string): Promise<CallBootstrap | null> {
  const r = await fetch(`${API}/call/open/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken}` },
  });
  if (!r.ok) return null;
  return r.json();
}

export async function requestWebchatCall(sessionToken: string, kind: CallKind, hostOrigin: string): Promise<CallBootstrap> {
  const response = await fetch(`${API}/call/request/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify({ kind, hostOrigin }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.detail || t("call.could_not_connect"));
  }
  return response.json();
}

// Виджет: отклонить приглашение, не открывая страницу звонка.
export async function declineWebchatCall(sessionToken: string): Promise<boolean> {
  const r = await fetch(`${API}/call/decline/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionToken}` },
  });
  return r.ok;
}

// Страница звонка: обмен invite token из ссылки TG/MAX на access token.
export async function resolveCallInvite(inviteToken: string): Promise<CallBootstrap | null> {
  const r = await fetch(`${CALLS_API}/invites/resolve/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: inviteToken }),
  });
  if (!r.ok) return null;
  return r.json();
}

async function callAccessAction(action: "accept" | "decline" | "end", accessToken: string): Promise<CallInfo> {
  const r = await fetch(`${CALLS_API}/access/${action}/`, {
    signal: AbortSignal.timeout(10000),
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
  });
  if (!r.ok) {
    const payload = await r.json().catch(() => ({ detail: t("call.could_not_act_on_call") })) as { detail?: string };
    throw new Error(payload.detail || t("call.could_not_act_on_call"));
  }
  return (await r.json()).call as CallInfo;
}

export async function fetchCallState(accessToken: string): Promise<CallStateEnvelope | null> {
  const r = await fetch(`${CALLS_API}/access/state/`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
  });
  if (!r.ok) return null;
  return r.json();
}
export const acceptCall = (accessToken: string) => callAccessAction("accept", accessToken);
export const declineCall = (accessToken: string) => callAccessAction("decline", accessToken);
export const endCall = (accessToken: string) => callAccessAction("end", accessToken);
