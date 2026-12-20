import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addDays,
  formatFullDay,
  formatWeekRange,
  getWeekDays,
  parseISODate,
  startOfWeek,
  toISODate,
} from "../utils/dates";
import { useIsMobile } from "./useIsMobile";

function startOfDay(d: Date): Date {
  const date = new Date(d);
  date.setHours(0, 0, 0, 0);
  return date;
}

function readInitialDate(): Date {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("date");
  if (raw) {
    const parsed = parseISODate(raw);
    if (parsed) return parsed;
  }
  return startOfDay(new Date());
}

/**
 * Навигация по периоду: на десктопе — вся неделя, на мобиле — выбранный день
 * плюс полоска всех 7 дней текущей недели для переключения в одно касание.
 */
export function usePeriodNav() {
  const isMobile = useIsMobile();
  const [selectedDay, setSelectedDay] = useState<Date>(readInitialDate);

  const selectedDayISO = toISODate(selectedDay);
  const todayISO = toISODate(new Date());

  useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedDayISO === todayISO) {
      url.searchParams.delete("date");
    } else {
      url.searchParams.set("date", selectedDayISO);
    }
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, [selectedDayISO, todayISO]);

  const weekStartISO = toISODate(startOfWeek(selectedDay));
  const weekStart = useMemo(() => new Date(`${weekStartISO}T00:00:00`), [weekStartISO]);
  const weekEnd = useMemo(() => addDays(weekStart, 6), [weekStart]);
  const weekDays = useMemo(() => getWeekDays(weekStart), [weekStart]);

  const step = isMobile ? 7 : 7;
  const days = useMemo(
    () => (isMobile ? [selectedDay] : weekDays),
    [isMobile, selectedDay, weekDays]
  );
  const title = isMobile ? formatFullDay(selectedDay) : formatWeekRange(weekStart);

  const prev = useCallback(() => setSelectedDay((d) => addDays(d, -step)), [step]);
  const next = useCallback(() => setSelectedDay((d) => addDays(d, step)), [step]);
  const today = useCallback(() => setSelectedDay(startOfDay(new Date())), []);
  const selectDay = useCallback((d: Date) => setSelectedDay(startOfDay(d)), []);

  const isCurrentPeriod = isMobile
    ? selectedDayISO === todayISO
    : todayISO >= toISODate(weekStart) && todayISO <= toISODate(weekEnd);

  return {
    isMobile,
    selectedDay,
    selectedDayISO,
    todayISO,
    weekStart,
    weekEnd,
    weekDays,
    days,
    title,
    isCurrentPeriod,
    prev,
    next,
    today,
    selectDay,
  };
}
