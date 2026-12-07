// Управление подпиской с клиентского маршрута: смена тарифа и мест, отмена и
// её отзыв, запрос возврата. Считает и исполняет всё закрытый модуль Backoffice.
import { api } from "../../api/client";

export type CloudPlan = {
  code: string;
  name: string;
  seat_price: number;
  incoming: number;
  incoming_basis: "organization" | "seat";
  seat_limit: number | null;
  history_months: number;
};

export type ChangeOutcome = "upgrade" | "scheduled";
export type ChangeResult = { outcome: ChangeOutcome; order_id?: string };

/** Условия, которые меняет владелец; не переданное сохраняет своё значение. */
export type ChangeConditions = {
  plan?: string;
  seats?: number;
  memberships?: number[];
};

function base(organizationId: string): string {
  return `/workspace/v1/cloud/organizations/${organizationId}`;
}

export function fetchPlans(organizationId: string): Promise<{ items: CloudPlan[] }> {
  return api<{ items: CloudPlan[] }>(`${base(organizationId)}/plans/`);
}

export function withdrawChange(organizationId: string): Promise<{ pending: boolean }> {
  return api<{ pending: boolean }>(`${base(organizationId)}/change/withdraw/`, {
    method: "POST", body: JSON.stringify({}),
  });
}

export function changeSubscription(organizationId: string, change: ChangeConditions): Promise<ChangeResult> {
  return api<ChangeResult>(`${base(organizationId)}/change/`, {
    method: "POST", body: JSON.stringify(change),
  });
}

export function cancelSubscription(organizationId: string): Promise<{ cancel_scheduled: boolean }> {
  return api<{ cancel_scheduled: boolean }>(`${base(organizationId)}/cancel/`, {
    method: "POST", body: JSON.stringify({}),
  });
}

export function withdrawCancel(organizationId: string): Promise<{ cancel_scheduled: boolean }> {
  return api<{ cancel_scheduled: boolean }>(`${base(organizationId)}/cancel/withdraw/`, {
    method: "POST", body: JSON.stringify({}),
  });
}

export function requestRefund(
  organizationId: string, paymentId: number, amount: number, reason: string,
): Promise<{ refund_id: string; status: string }> {
  return api<{ refund_id: string; status: string }>(
    `${base(organizationId)}/payments/${paymentId}/refund-request/`,
    { method: "POST", body: JSON.stringify({ amount, reason }) },
  );
}

/** Месячная цена набора мест по опубликованному тарифу. */
export function monthlyPrice(plan: CloudPlan, seats: number): number {
  return plan.seat_price * seats;
}

/** Прибавка объёма обращений при переходе на тариф с посеместным объёмом. */
export function incomingFor(plan: CloudPlan, seats: number): number {
  return plan.incoming_basis === "seat" ? plan.incoming * seats : plan.incoming;
}
