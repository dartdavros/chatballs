/** Дата границы доступной переписки: срок истории нового тарифа от границы периода. */
export function historyFrom(periodEnd: string, months: number): string | null {
  const end = Date.parse(periodEnd);
  if (!Number.isFinite(end)) return null;
  const date = new Date(end);
  date.setMonth(date.getMonth() - months);
  return date.toISOString();
}

/** The billing calendar is Moscow time and clamps the anchor to the last day of the month. */
export function nextMonthlyBoundary(instant: Date): string {
  const offset = 3 * 3600000;
  const local = new Date(instant.getTime() + offset);
  const day = local.getUTCDate();
  local.setUTCDate(1);
  local.setUTCMonth(local.getUTCMonth() + 1);
  const last = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0)).getUTCDate();
  local.setUTCDate(Math.min(day, last));
  return new Date(local.getTime() - offset).toISOString();
}
