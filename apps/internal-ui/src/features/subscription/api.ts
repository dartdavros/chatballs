import { api, ApiError } from "../../api/client";
import type { Subscription } from "./model";

// Клиентский маршрут облачного модуля. Хост рабочего пространства проксирует
// его в закрытый Backoffice и передаёт только сессию Chatballs; продукт прав на
// служебные команды не получает.
export function fetchSubscription(organizationPublicId: string): Promise<Subscription> {
  return api<Subscription>(`/workspace/v1/cloud/organizations/${organizationPublicId}/subscription/`);
}

export type SubscriptionFailure = "denied" | "missing" | "error";

/** Отказ в доступе, отсутствующая организация и сбой загрузки — разные экраны. */
export function failureOf(error: unknown): SubscriptionFailure {
  if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return "denied";
  if (error instanceof ApiError && error.status === 404) return "missing";
  return "error";
}
