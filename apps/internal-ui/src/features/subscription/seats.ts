import { api } from "../../api/client";
import type { SeatUsage } from "../../types";
import type { EmployeesPayload } from "../employees/api";

// Занятость операторских мест считает открытый Chatballs тем же правилом, что и
// выдачу места, и отдаёт готовый блок `seats` вместе со списком сотрудников.
// Для блока достаточна одна строка: фильтры списка на него не влияют.
export async function fetchSeatUsage(): Promise<SeatUsage | null> {
  const payload = await api<EmployeesPayload>("/api/v1/employees/?pageSize=1");
  return payload.seats ?? null;
}
