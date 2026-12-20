import type { ReactNode } from "react";
import { formatWeekdayShort, toISODate } from "../utils/dates";
import { IconChevronLeft, IconChevronRight } from "./Icons";

interface Props {
  title: string;
  isMobile: boolean;
  isCurrentPeriod: boolean;
  weekDays: Date[];
  selectedDayISO: string;
  todayISO: string;
  activeDates?: Set<string>;
  onPrev: () => void;
  onToday: () => void;
  onNext: () => void;
  onSelectDay: (day: Date) => void;
  actions?: ReactNode;
}

export default function PeriodHeader({
  title,
  isMobile,
  isCurrentPeriod,
  weekDays,
  selectedDayISO,
  todayISO,
  activeDates,
  onPrev,
  onToday,
  onNext,
  onSelectDay,
  actions,
}: Props) {
  return (
    <div className="period-header-wrap">
      <div className="period-header">
        <div className="period-header-left">
          <h2 className="period-title">{title}</h2>
        </div>

        <div className="period-header-right">
          <div className="period-controls" role="group" aria-label="Навигация по датам">
            <button
              type="button"
              className="period-ctrl-btn"
              onClick={onPrev}
              aria-label="Предыдущая неделя"
              title="Предыдущая неделя"
            >
              <IconChevronLeft size={16} />
            </button>
            <button
              type="button"
              className={`period-today-btn ${isCurrentPeriod ? "is-current" : ""}`}
              onClick={onToday}
            >
              Сегодня
            </button>
            <button
              type="button"
              className="period-ctrl-btn"
              onClick={onNext}
              aria-label="Следующая неделя"
              title="Следующая неделя"
            >
              <IconChevronRight size={16} />
            </button>
          </div>
          {actions}
        </div>
      </div>

      {isMobile ? (
        <div className="mobile-day-strip" role="tablist" aria-label="Дни недели">
          {weekDays.map((day) => {
            const iso = toISODate(day);
            const isSelected = iso === selectedDayISO;
            const isToday = iso === todayISO;
            const hasActivity = activeDates?.has(iso) ?? false;
            return (
              <button
                key={iso}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`day-pill ${isSelected ? "is-selected" : ""} ${isToday ? "is-today" : ""}`}
                onClick={() => onSelectDay(day)}
              >
                <span className="day-pill-weekday">{formatWeekdayShort(day)}</span>
                <span className="day-pill-num">{day.getDate()}</span>
                <span
                  className={`day-pill-dot ${hasActivity ? "is-visible" : ""}`}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
