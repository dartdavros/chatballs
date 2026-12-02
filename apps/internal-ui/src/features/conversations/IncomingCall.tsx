import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import { QueueWidget } from "../call-queue/QueueWidget";
import { takeCall, type WaitingCall } from "../call-queue/api";
import { isTerminalCallStatus, useCallTab } from "@chatballs/ui";
import { t } from "../../i18n";
import { useRealtimeEvent } from "../realtime/RealtimeProvider";
import { CallOverlay } from "./CallOverlay";
import {
  acceptIncomingCall, cancelCall, declineIncomingCall, fetchCall, fetchIncomingCall,
  fetchStaffCallAccess, requestCall, type ApiCall, type CallAccess,
} from "./conversationApi";
import { fetchConversation, toConversationListItem } from "./model";
import type { ConversationListItem } from "./types";

type ActiveCall = { call: ApiCall; dialog: ConversationListItem; access: CallAccess; resume: boolean };

export function IncomingCall({ viewerId }: { viewerId: number }) {
  const [active, setActive] = useState<ActiveCall | null>(null);
  const [errorText, setErrorText] = useState("");
  const { acquire, owns, forget } = useCallTab("STAFF");
  const current = useRef(active);
  const checking = useRef(false);
  const acting = useRef(false);
  const generation = useRef(0);
  const mounted = useRef(true);
  current.current = active;

  function update(call: ApiCall) {
    setActive((previous) => previous?.call.id === call.id && !isTerminalCallStatus(previous.call.status)
      ? { ...previous, call } : previous);
  }

  const check = useCallback(async () => {
    if (checking.current || acting.current) return;
    const version = generation.current;
    checking.current = true;
    try {
      const visible = current.current;
      if (visible && !isTerminalCallStatus(visible.call.status)) {
        const refreshed = await fetchCall(visible.call.id);
        const moved = refreshed.initiatorSide === "CUSTOMER" && "receivingUserId" in refreshed
          && refreshed.receivingUserId !== viewerId && !isTerminalCallStatus(refreshed.status);
        if (mounted.current) setActive((previous) => previous?.call === visible.call
          ? moved ? null : { ...previous, call: refreshed } : previous);
        if (moved) forget();
        return;
      }
      const call = await fetchIncomingCall();
      if (!call || (call.queued && call.status === "RINGING") || (call.status !== "RINGING" && !owns(call.id))) return;
      const [access, detail] = await Promise.all([
        fetchStaffCallAccess(call.id), fetchConversation(call.conversationId),
      ]);
      if (mounted.current && version === generation.current && await acquire(call.id, call.status !== "RINGING")) {
        if (!mounted.current) { forget(); return; }
        setErrorText("");
        setActive({ call, access, dialog: toConversationListItem(detail, { viewerId }), resume: call.status !== "RINGING" });
      }
    } catch (error) {
      if (version === generation.current && error instanceof ApiError && [403, 404].includes(error.status) && mounted.current) {
        forget();
        setActive(null);
      }
      // A transient failure leaves the invitation eligible for the next poll.
    } finally {
      checking.current = false;
    }
  }, [viewerId, acquire, owns, forget]);

  useRealtimeEvent("notifications.changed", () => void check());
  useEffect(() => {
    mounted.current = true;
    void check();
    const timer = setInterval(() => void check(), 2500);
    return () => { mounted.current = false; clearInterval(timer); };
  }, [check]);

  async function take(entry: WaitingCall) {
    if (acting.current || (current.current && !isTerminalCallStatus(current.current.call.status))) return;
    acting.current = true;
    generation.current++;
    try {
      const detail = await fetchConversation(entry.conversationId);
      if (!mounted.current) return;
      if (!await acquire(entry.id)) throw new Error(t("conversations.could_not_request_call"));
      const { call, ...access } = await takeCall(entry.id);
      if (mounted.current) {
        setErrorText("");
        setActive({ call, access, dialog: toConversationListItem(detail, { viewerId }), resume: true });
      }
    } catch (error) {
      // A lost response can follow a committed claim. Keep the tab marker so polling can resume it.
      if (error instanceof ApiError && error.status < 500 && owns(entry.id)) forget();
      throw error;
    } finally { acting.current = false; }
  }

  const queue = <QueueWidget key={viewerId} viewerId={viewerId} onTake={take} />;
  if (!active) return queue;
  const { call, access, dialog, resume } = active;

  async function answer() {
    if (acting.current) return false;
    acting.current = true;
    setErrorText("");
    try {
      const answered = await acceptIncomingCall(access.accessToken);
      setActive((previous) => previous?.call.id === call.id && previous.call.status === "RINGING"
        ? { ...previous, call: { ...previous.call, ...answered } } : previous);
      return true;
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : t("conversations.could_not_request_call"));
      return false;
    } finally { acting.current = false; }
  }

  async function close() {
    try {
      if (call.initiatorSide === "CUSTOMER" && call.status === "RINGING") {
        await declineIncomingCall(access.accessToken);
      } else if (!isTerminalCallStatus(call.status)) {
        await cancelCall(call.id);
      }
      forget();
      setActive(previous => previous?.call.id === call.id ? null : previous);
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : t("conversations.could_not_cancel_call"));
    }
  }

  async function retry() {
    if (acting.current) return;
    setErrorText("");
    if (!isTerminalCallStatus(call.status)) return;
    acting.current = true;
    try {
      const created = await requestCall(call.conversationId, call.kind);
      setActive((previous) => previous?.call.id === call.id
        ? { ...previous, ...created, resume: false } : previous);
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : t("conversations.could_not_request_call"));
    } finally {
      acting.current = false;
    }
  }

  return <>{queue}<CallOverlay open dialog={dialog} call={call} requestedKind={call.kind} access={access}
    errorText={errorText} resume={resume} onCallChange={update} onAnswer={answer}
    onRetry={() => void retry()} onClose={() => void close()} onCancel={() => void close()} /></>;
}
