import { useMemo } from "react";
import type { EntryWithContext } from "../types";
import { toISODate } from "../utils/dates";
import DayColumn from "./DayColumn";

interface Props {
  days: Date[];
  entries: EntryWithContext[];
  loading: boolean;
  todayISO: string;
  onAddClick: (date: string) => void;
  onEntryClick: (entry: EntryWithContext) => void;
}

const EMPTY_ENTRIES: EntryWithContext[] = [];

export default function WeekView({
  days,
  entries,
  loading,
  todayISO,
  onAddClick,
  onEntryClick,
}: Props) {
  const entriesByDate = useMemo(() => {
    const map = new Map<string, EntryWithContext[]>();
    for (const entry of entries) {
      const list = map.get(entry.date);
      if (list) {
        list.push(entry);
      } else {
        map.set(entry.date, [entry]);
      }
    }
    return map;
  }, [entries]);

  return (
    <div
      className={`week-grid ${days.length === 1 ? "week-grid--single" : ""} ${loading ? "is-loading" : ""}`}
    >
      {days.map((day) => {
        const dayISO = toISODate(day);
        return (
          <DayColumn
            key={dayISO}
            date={day}
            isToday={dayISO === todayISO}
            entries={entriesByDate.get(dayISO) ?? EMPTY_ENTRIES}
            onAddClick={() => onAddClick(dayISO)}
            onEntryClick={onEntryClick}
          />
        );
      })}
    </div>
  );
}
