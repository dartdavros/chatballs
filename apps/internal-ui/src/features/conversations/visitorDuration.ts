import { fmt, tn } from "../../i18n";

const MINUTE = 60_000;

function addCalendarMonths(start: Date, months: number): number {
  const target = new Date(start);
  target.setUTCDate(1);
  target.setUTCMonth(target.getUTCMonth() + months + 1, 0);
  target.setUTCDate(Math.min(start.getUTCDate(), target.getUTCDate()));
  return target.getTime();
}

export function visitorDuration(since: string, now = Date.now()): string {
  const start = new Date(since);
  if (!Number.isFinite(start.getTime()) || now - start.getTime() < MINUTE) return "";
  const end = new Date(now);
  let months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth();
  if (addCalendarMonths(start, months) > now) months -= 1;
  let remaining = Math.floor((now - addCalendarMonths(start, months)) / MINUTE);
  const parts: string[] = [];
  const append = (unit: "year" | "month" | "week" | "day" | "hour" | "minute", count: number) => {
    if (count > 0) parts.push(tn(`visitor.duration_${unit}`, count, { count: fmt.number(count) }));
  };
  append("year", Math.floor(months / 12));
  append("month", months % 12);
  const units = [["week", 10_080], ["day", 1_440], ["hour", 60], ["minute", 1]] as const;
  for (const [unit, size] of units) {
    append(unit, Math.floor(remaining / size));
    remaining %= size;
  }
  return parts.join(" ");
}
