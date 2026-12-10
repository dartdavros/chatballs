// Расчёты панелей управления подпиской. Повторяют правило закрытого модуля:
// доплата и прибавка к объёму считаются пропорционально оставшейся части
// оплаченного периода (кадры 20–22, «Доплата за оставшийся период»).

/** Доля оплаченного периода, которая ещё не прошла. */
export function remainingShare(periodStart: string, periodEnd: string, now: Date): number {
  const start = Date.parse(periodStart);
  const end = Date.parse(periodEnd);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.min(1, Math.max(0, (end - now.getTime()) / (end - start)));
}

/** Доплата сейчас: разница месячной стоимости за оставшуюся часть периода. */
export function dueNow(currentMonthly: number, targetMonthly: number, share: number): number {
  return Math.max(0, Math.round((targetMonthly - currentMonthly) * share));
}

/** Объём обращений текущего периода при добавлении мест или повышении тарифа. */
export function periodicContacts(currentContacts: number, targetContacts: number, share: number, credited = currentContacts): number {
  return Math.round(credited + (targetContacts - currentContacts) * share);
}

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
