import { api } from "../../api/client";
import type { ApiCall, CallAccess, CallKind } from "../conversations/conversationApi";

export type WaitingCall = {
  id: string;
  conversationId: number;
  contactName: string;
  requestedAt: string;
  kind: CallKind;
};

export type ActiveQueueCall = { id: string; contactName: string; staffName: string; connectedAt: string };
export const fetchCallQueue = () =>
  api<{ items: WaitingCall[]; activeCalls: ActiveQueueCall[] }>("/api/v1/calls/queue/");

export const takeCall = (id: string) =>
  api<CallAccess & { call: ApiCall }>(`/api/v1/calls/queue/${id}/take/`, { method: "POST" });
