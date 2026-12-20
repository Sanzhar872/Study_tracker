import { memo } from "react";
import type { EntryWithContext } from "../types";
import { formatDayLabel, formatWeekdayShort } from "../utils/dates";
import { formatDuration } from "../utils/duration";
import EntryCard from "./EntryCard";
import { IconPlus } from "./Icons";

interface Props {
  date: Date;
  isToday: boolean;
  entries: EntryWithContext[];
  onAddClick: () => void;
  onEntryClick: (entry: EntryWithContext) => void;
}

const DayColumn = memo(function DayColumn({
  date,
  isToday,
  entries,
  onAddClick,
  onEntryClick,
}: Props) {
  const total = entries.reduce((sum, e) => sum + e.hours, 0);
  const fullLabel = formatDayLabel(date);

  return (
    <section
      className={`day-column ${isToday ? "is-today" : ""}`}
      aria-label={fullLabel}
    >
      <header className="day-header">
        <div className="day-header-date">
          <span className="day-weekday">{formatWeekdayShort(date)}</span>
          <span className={`day-num ${isToday ? "is-today" : ""}`}>{date.getDate()}</span>
        </div>
        <button
          type="button"
          className="day-add-btn"
          onClick={onAddClick}
          aria-label={`Добавить запись на ${fullLabel}`}
          title="Добавить запись"
        >
          <IconPlus size={14} />
        </button>
      </header>

      <div className="day-cards">
        {entries.length > 0 ? (
          entries.map((entry) => (
            <EntryCard key={entry.id} entry={entry} onClick={() => onEntryClick(entry)} />
          ))
        ) : (
          <button
            type="button"
            className="day-empty-trigger"
            onClick={onAddClick}
            aria-label={`Добавить занятие на ${fullLabel}`}
          >
            <IconPlus size={14} />
            <span>Добавить</span>
          </button>
        )}
      </div>

      {entries.length > 0 ? (
        <footer className="day-total">
          <span>Итого</span>
          <strong>{formatDuration(total)}</strong>
        </footer>
      ) : null}
    </section>
  );
});

export default DayColumn;
