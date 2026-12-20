import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { Task } from "../types";
import { toISODate } from "../utils/dates";
import { usePeriodNav } from "../hooks/usePeriodNav";
import PeriodHeader from "../components/PeriodHeader";
import PlannerDay from "../components/PlannerDay";
import DayChatSheet from "../components/DayChatSheet";
import Toast, { type ToastItem } from "../components/Toast";

const EMPTY_TASKS: Task[] = [];

export default function PlannerPage() {
  const nav = usePeriodNav();
  const { weekStart, weekEnd, weekDays, todayISO } = nav;
  const [tasks, setTasks] = useState<Task[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [openChatISO, setOpenChatISO] = useState<string | null>(null);

  // Delayed delete queue so Undo cancels the API call cleanly.
  const pendingDeletesRef = useRef<Map<number, { task: Task; timer: number }>>(new Map());

  useEffect(() => {
    let cancelled = false;
    setError(null);
    api.tasks
      .listRange(toISODate(weekStart), toISODate(weekEnd))
      .then((data) => {
        if (!cancelled) setTasks(data);
      })
      .catch(() => {
        if (!cancelled)
          setError("Не удалось загрузить дела. Проверьте подключение и обновите страницу.");
      });
    return () => {
      cancelled = true;
    };
  }, [weekStart, weekEnd]);

  // Flush any pending deletions if the user navigates away.
  useEffect(() => {
    const map = pendingDeletesRef.current;
    return () => {
      for (const [id, entry] of map.entries()) {
        window.clearTimeout(entry.timer);
        api.tasks.remove(id).catch(() => {});
      }
      map.clear();
    };
  }, []);

  const handleAdd = useCallback(async (date: string, text: string) => {
    setError(null);
    try {
      const task = await api.tasks.create({ date, text });
      setTasks((prev) => [...prev, task]);
    } catch (e) {
      setError("Не удалось добавить запись. Попробуйте ещё раз.");
      throw e;
    }
  }, []);

  const handleUpdateText = useCallback(async (task: Task, text: string) => {
    setError(null);
    const prevText = task.text;
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, text } : t)));
    try {
      const updated = await api.tasks.update(task.id, { text });
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch (e) {
      setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, text: prevText } : t)));
      setError("Не удалось сохранить изменения");
      throw e;
    }
  }, []);

  const handleToggle = useCallback((task: Task) => {
    const done = !task.done;
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, done } : t)));
    api.tasks.update(task.id, { done }).catch(() => {
      setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, done: task.done } : t)));
      setError("Не удалось сохранить изменение статуса");
    });
  }, []);

  const handleDelete = useCallback((task: Task) => {
    setTasks((prev) => prev.filter((t) => t.id !== task.id));

    const timer = window.setTimeout(() => {
      pendingDeletesRef.current.delete(task.id);
      api.tasks.remove(task.id).catch(() => {
        setTasks((prev) => [...prev, task].sort((a, b) => a.id - b.id));
        setError("Не удалось удалить запись");
      });
    }, 4500);

    pendingDeletesRef.current.set(task.id, { task, timer });

    setToast({
      id: Date.now(),
      message: "Запись удалена",
      actionLabel: "Отменить",
      onAction: () => {
        const entry = pendingDeletesRef.current.get(task.id);
        if (!entry) return;
        window.clearTimeout(entry.timer);
        pendingDeletesRef.current.delete(task.id);
        setTasks((prev) => [...prev, entry.task].sort((a, b) => a.id - b.id));
      },
    });
  }, []);

  const { tasksByDate, activeDates, totalTasks, doneTasks } = useMemo(() => {
    const map = new Map<string, Task[]>();
    const dates = new Set<string>();
    let done = 0;
    for (const task of tasks) {
      if (task.done) done += 1;
      dates.add(task.date);
      const list = map.get(task.date);
      if (list) {
        list.push(task);
      } else {
        map.set(task.date, [task]);
      }
    }
    return {
      tasksByDate: map,
      activeDates: dates,
      totalTasks: tasks.length,
      doneTasks: done,
    };
  }, [tasks]);

  const progressPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const openChatIndex = useMemo(() => {
    if (!openChatISO) return -1;
    return weekDays.findIndex((d) => toISODate(d) === openChatISO);
  }, [openChatISO, weekDays]);

  const openChatDate = openChatIndex >= 0 ? weekDays[openChatIndex] : null;

  return (
    <div className="planner-page">
      <div className="page-intro">
        <div>
          <h1 className="page-title">Планировщик</h1>
          <p className="page-subtitle">
            Нажмите на любой день, чтобы открыть чат заметок, ссылок и задач
          </p>
        </div>

        <div className="planner-progress-pill" aria-label="Прогресс выполнения за неделю">
          <div className="planner-progress-top">
            <span className="planner-progress-label">Выполнено за неделю</span>
            <strong className="planner-progress-nums">
              {doneTasks} / {totalTasks}
              {totalTasks > 0 ? <span className="planner-progress-pct"> · {progressPct}%</span> : null}
            </strong>
          </div>
          <div className="planner-progress-track" aria-hidden="true">
            <div className="planner-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      </div>

      <PeriodHeader
        title={nav.title}
        isMobile={nav.isMobile}
        isCurrentPeriod={nav.isCurrentPeriod}
        weekDays={nav.weekDays}
        selectedDayISO={nav.selectedDayISO}
        todayISO={nav.todayISO}
        activeDates={activeDates}
        onPrev={nav.prev}
        onToday={nav.today}
        onNext={nav.next}
        onSelectDay={nav.selectDay}
      />

      {error ? (
        <div className="form-error" role="alert" aria-live="polite">
          {error}
        </div>
      ) : null}

      <div
        className={`week-grid planner-grid ${nav.days.length === 1 ? "week-grid--single" : ""}`}
      >
        {nav.days.map((day) => {
          const dayISO = toISODate(day);
          return (
            <PlannerDay
              key={dayISO}
              date={day}
              isToday={dayISO === todayISO}
              tasks={tasksByDate.get(dayISO) ?? EMPTY_TASKS}
              isSingleView={nav.days.length === 1}
              onOpenChat={() => setOpenChatISO(dayISO)}
              onToggle={handleToggle}
            />
          );
        })}
      </div>

      {openChatDate && openChatISO ? (
        <DayChatSheet
          date={openChatDate}
          isToday={openChatISO === todayISO}
          tasks={tasksByDate.get(openChatISO) ?? EMPTY_TASKS}
          canPrev={openChatIndex > 0}
          canNext={openChatIndex >= 0 && openChatIndex < weekDays.length - 1}
          onPrevDay={() => {
            if (openChatIndex > 0) setOpenChatISO(toISODate(weekDays[openChatIndex - 1]));
          }}
          onNextDay={() => {
            if (openChatIndex >= 0 && openChatIndex < weekDays.length - 1) {
              setOpenChatISO(toISODate(weekDays[openChatIndex + 1]));
            }
          }}
          onAdd={(text) => handleAdd(openChatISO, text)}
          onUpdateText={handleUpdateText}
          onToggle={handleToggle}
          onDelete={handleDelete}
          onClose={() => setOpenChatISO(null)}
        />
      ) : null}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
