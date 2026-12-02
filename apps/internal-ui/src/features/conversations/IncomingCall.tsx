import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../api/client";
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
  const mounted = useRef(true);
  current.current = active;

  function update(call: ApiCall) {
    setActive((previous) => previous?.call.id === call.id && !isTerminalCallStatus(previous.call.status)
      ? { ...previous, call } : previous);
  }

  const check = useCallback(async () => {
    if (checking.current) return;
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
      if (!call || (call.status !== "RINGING" && !owns(call.id))) return;
      const [access, detail] = await Promise.all([
        fetchStaffCallAccess(call.id), fetchConversation(call.conversationId),
      ]);
      if (mounted.current && await acquire(call.id, call.status !== "RINGING")) {
        if (!mounted.current) { forget(); return; }
        setErrorText("");
        setActive({ call, access, dialog: toConversationListItem(detail, { viewerId }), resume: call.status !== "RINGING" });
      }
    } catch (error) {
      if (error instanceof ApiError && [403, 404].includes(error.status) && mounted.current) {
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

  if (!active) return null;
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

  return <CallOverlay open dialog={dialog} call={call} requestedKind={call.kind} access={access}
    errorText={errorText} resume={resume} onCallChange={update} onAnswer={answer}
    onRetry={() => void retry()} onClose={() => void close()} onCancel={() => void close()} />;
}
