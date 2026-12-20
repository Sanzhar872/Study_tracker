const DAY_LABEL_FMT = new Intl.DateTimeFormat("ru-RU", {
  weekday: "short",
  day: "numeric",
  month: "short",
});

const WEEKDAY_SHORT_FMT = new Intl.DateTimeFormat("ru-RU", { weekday: "short" });
const FULL_DAY_FMT = new Intl.DateTimeFormat("ru-RU", {
  weekday: "long",
  day: "numeric",
  month: "long",
});
const RANGE_START_FMT = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" });
const RANGE_END_FMT = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const RANGE_SAME_MONTH_START_FMT = new Intl.DateTimeFormat("ru-RU", { day: "numeric" });

export function toISODate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseISODate(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Monday-start week containing the given date.
export function startOfWeek(d: Date): Date {
  const date = new Date(d);
  const day = date.getDay(); // 0 = Sunday
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

export function addDays(d: Date, days: number): Date {
  const date = new Date(d);
  date.setDate(date.getDate() + days);
  return date;
}

export function getWeekDays(weekStart: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

export function formatDayLabel(d: Date): string {
  return DAY_LABEL_FMT.format(d);
}

export function formatWeekdayShort(d: Date): string {
  return WEEKDAY_SHORT_FMT.format(d).replace(/\.$/, "");
}

export function formatWeekRange(weekStart: Date): string {
  const weekEnd = addDays(weekStart, 6);
  const sameMonth =
    weekStart.getMonth() === weekEnd.getMonth() &&
    weekStart.getFullYear() === weekEnd.getFullYear();
  const startStr = sameMonth
    ? RANGE_SAME_MONTH_START_FMT.format(weekStart)
    : RANGE_START_FMT.format(weekStart);
  return `${startStr} – ${RANGE_END_FMT.format(weekEnd)}`;
}

export function formatFullDay(d: Date): string {
  return FULL_DAY_FMT.format(d);
}
