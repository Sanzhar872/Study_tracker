import { memo } from "react";
import type { Task } from "../types";
import { formatDayLabel, formatWeekdayShort } from "../utils/dates";
import { hasMarkdownSyntax, stripMarkdownForPreview } from "./MarkdownContent";
import { IconCheck, IconMaximize, IconPlus } from "./Icons";

const MAX_VISIBLE_PREVIEWS = 4;

interface Props {
  date: Date;
  isToday: boolean;
  tasks: Task[];
  isSingleView: boolean;
  onOpenChat: () => void;
  onToggle: (task: Task) => void;
}

const PlannerDay = memo(function PlannerDay({
  date,
  isToday,
  tasks,
  isSingleView,
  onOpenChat,
  onToggle,
}: Props) {
  const doneCount = tasks.reduce((sum, t) => sum + (t.done ? 1 : 0), 0);
  const fullLabel = formatDayLabel(date);

  const visibleTasks = isSingleView ? tasks : tasks.slice(0, MAX_VISIBLE_PREVIEWS);
  const hiddenCount = tasks.length - visibleTasks.length;

  return (
    <section
      className={`day-column planner-day ${isToday ? "is-today" : ""}`}
      aria-label={fullLabel}
    >
      <header className="day-header">
        <button
          type="button"
          className="day-header-trigger"
          onClick={onOpenChat}
          aria-label={`Открыть чат за ${fullLabel}`}
        >
          <span className="day-weekday">{formatWeekdayShort(date)}</span>
          <span className={`day-num ${isToday ? "is-today" : ""}`}>{date.getDate()}</span>
        </button>

        <button
          type="button"
          className="day-add-btn"
          onClick={onOpenChat}
          aria-label={`Открыть или добавить заметку на ${fullLabel}`}
          title={tasks.length > 0 ? "Развернуть чат дня" : "Написать в день"}
        >
          {tasks.length > 0 ? <IconMaximize size={13} /> : <IconPlus size={14} />}
        </button>
      </header>

      {tasks.length > 0 ? (
        <ul className="task-list">
          {visibleTasks.map((task) => {
            const preview = stripMarkdownForPreview(task.text);
            const isMd = hasMarkdownSyntax(task.text);
            return (
              <li key={task.id} className={`task-preview-item ${task.done ? "is-done" : ""}`}>
                <label className="task-preview-check">
                  <input
                    type="checkbox"
                    checked={task.done}
                    onChange={() => onToggle(task)}
                    aria-label={
                      task.done ? `Снять отметку: ${preview}` : `Выполнить: ${preview}`
                    }
                  />
                  <span className="task-checkbox-ui" aria-hidden="true">
                    {task.done ? <IconCheck size={12} strokeWidth={2.5} /> : null}
                  </span>
                </label>

                <button
                  type="button"
                  className="task-preview-btn"
                  onClick={onOpenChat}
                  title="Открыть полностью"
                >
                  <span className="task-preview-text">
                    {isMd ? <span className="task-md-badge">MD</span> : null}
                    {preview}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <button
          type="button"
          className="day-empty-trigger"
          onClick={onOpenChat}
          aria-label={`Написать первую заметку на ${fullLabel}`}
        >
          <IconPlus size={14} />
          <span>Написать…</span>
        </button>
      )}

      {hiddenCount > 0 ? (
        <button type="button" className="day-more-btn" onClick={onOpenChat}>
          Ещё {hiddenCount} · открыть чат
        </button>
      ) : null}

      {tasks.length > 0 ? (
        <button type="button" className="day-total day-total--btn" onClick={onOpenChat}>
          <span>Открыть чат</span>
          <strong>
            {doneCount} / {tasks.length}
          </strong>
        </button>
      ) : null}
    </section>
  );
});

export default PlannerDay;
