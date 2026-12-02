import { api } from "../../api/client";
import type { ApiCall, CallAccess, CallKind } from "../conversations/conversationApi";

export type WaitingCall = {
  id: string;
  conversationId: number;
  contactName: string;
  requestedAt: string;
  kind: CallKind;
};

export const waitingCalls = () =>
  api<{ items: WaitingCall[] }>("/api/v1/calls/queue/").then(result => result.items);

export const takeCall = (id: string) =>
  api<CallAccess & { call: ApiCall }>(`/api/v1/calls/queue/${id}/take/`, { method: "POST" });
