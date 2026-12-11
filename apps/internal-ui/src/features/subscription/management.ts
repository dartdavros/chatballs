// Управление подпиской с клиентского маршрута: смена тарифа и мест, отмена и
// её отзыв, запрос возврата. Считает и исполняет всё закрытый модуль Backoffice.
import { api } from "../../api/client";

export type CloudPlan = {
  code: string;
  name: string;
  seat_price: number;
  monthly_price: number;
  incoming: number;
  incoming_basis: "organization" | "seat";
  seat_limit: number | null;
  history_months: number;
};

export type ChangeOutcome = "upgrade" | "scheduled";
export type ChangeResult = { outcome: ChangeOutcome; order_id?: string };

/** Условия, которые меняет владелец; не переданное сохраняет своё значение. */
export type ChangeConditions = {
  quote_revision?: string;
  plan?: string;
  seats?: number;
  memberships?: number[];
  portal_id?: number;
};

function base(organizationId: string): string {
  return `/workspace/v1/cloud/organizations/${organizationId}`;
}

export async function fetchPlans(organizationId: string): Promise<{ items: CloudPlan[] }> {
  const catalog = await api<{ items: CloudPlan[] }>(`${base(organizationId)}/plans/`);
  if (!catalog.items.every(plan => Number.isSafeInteger(plan.monthly_price) && plan.monthly_price >= 0)) {
    throw new Error("Missing subscription pricing");
  }
  return catalog;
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

export function setAutopay(organizationId: string, enabled: boolean) {
  return api(`${base(organizationId)}/subscription/autopay/`, { method: "POST", body: JSON.stringify({enabled}) });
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
