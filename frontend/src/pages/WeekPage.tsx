import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import type { EntryWithContext, Subject, Topic } from "../types";
import { toISODate } from "../utils/dates";
import { formatDuration } from "../utils/duration";
import { usePeriodNav } from "../hooks/usePeriodNav";
import PeriodHeader from "../components/PeriodHeader";
import WeekView from "../components/WeekView";
import AddEntryModal from "../components/AddEntryModal";
import HoursChart from "../components/HoursChart";
import StudyTimer from "../components/StudyTimer";
import {
  IconAward,
  IconBook,
  IconClock,
  IconFlame,
  IconPlus,
  IconSpark,
} from "../components/Icons";

interface Props {
  onGoToManage: () => void;
}

function pluralizeRu(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} ${one}`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} ${few}`;
  return `${n} ${many}`;
}

export default function WeekPage({ onGoToManage }: Props) {
  const nav = usePeriodNav();
  const { weekStart, weekEnd, weekDays, todayISO, selectedDayISO } = nav;
  const [entries, setEntries] = useState<EntryWithContext[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [loadedMeta, setLoadedMeta] = useState(false);
  const [chartRefreshKey, setChartRefreshKey] = useState(0);
  const [modalState, setModalState] = useState<
    | { mode: "create"; date: string }
    | { mode: "edit"; entry: EntryWithContext }
    | null
  >(null);

  const loadEntries = useCallback(() => {
    setLoadingEntries(true);
    api.entries
      .listRange(toISODate(weekStart), toISODate(weekEnd))
      .then(setEntries)
      .finally(() => setLoadingEntries(false));
  }, [weekStart, weekEnd]);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.subjects.list(), api.topics.list()])
      .then(([subjData, topicData]) => {
        if (cancelled) return;
        setSubjects(subjData);
        setTopics(topicData);
      })
      .finally(() => {
        if (!cancelled) setLoadedMeta(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleTopicCreated = useCallback((topic: Topic) => {
    setTopics((prev) => [...prev, topic]);
  }, []);

  const handleSaved = useCallback(() => {
    setModalState(null);
    loadEntries();
    setChartRefreshKey((k) => k + 1);
  }, [loadEntries]);

  // Single-pass dashboard KPI aggregation
  const stats = useMemo(() => {
    let weekHours = 0;
    let todayHours = 0;
    const hoursByDay = new Map<string, number>();
    const subjectTotals = new Map<number, { subject: Subject; hours: number }>();

    for (const entry of entries) {
      weekHours += entry.hours;
      if (entry.date === todayISO) {
        todayHours += entry.hours;
      }
      hoursByDay.set(entry.date, (hoursByDay.get(entry.date) ?? 0) + entry.hours);

      const subj = entry.topic.subject;
      const existing = subjectTotals.get(subj.id);
      if (existing) {
        existing.hours += entry.hours;
      } else {
        subjectTotals.set(subj.id, { subject: subj, hours: entry.hours });
      }
    }

    let topSubject: { subject: Subject; hours: number } | null = null;
    for (const item of subjectTotals.values()) {
      if (!topSubject || item.hours > topSubject.hours) {
        topSubject = item;
      }
    }

    const activeDates = new Set<string>(hoursByDay.keys());
    const avgMastery =
      topics.length > 0
        ? Math.round(topics.reduce((acc, t) => acc + t.mastery, 0) / topics.length)
        : 0;

    return {
      weekHours,
      todayHours,
      sessionCount: entries.length,
      activeDaysCount: activeDates.size,
      activeDates,
      hoursByDay,
      topSubject,
      avgMastery,
    };
  }, [entries, todayISO, topics]);

  const quickAddDate = nav.isMobile ? selectedDayISO : todayISO;

  return (
    <div className="dashboard">
      <div className="page-intro">
        <div>
          <h1 className="page-title">Дашборд</h1>
          <p className="page-subtitle">Обзор учебной недели, фокус-таймер и статистика</p>
        </div>
        {subjects.length > 0 ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setModalState({ mode: "create", date: quickAddDate })}
          >
            <IconPlus size={16} />
            <span>Добавить запись</span>
          </button>
        ) : null}
      </div>

      {loadedMeta && subjects.length === 0 ? (
        <section className="onboarding-banner" aria-label="Начало работы">
          <div className="onboarding-icon" aria-hidden="true">
            <IconBook size={24} />
          </div>
          <div className="onboarding-body">
            <h2 className="onboarding-title">Добавьте свой первый предмет</h2>
            <p className="onboarding-text">
              Создайте предметы и темы во вкладке «Предметы и темы» — после этого сможете запускать
              таймер, записывать занятия и отслеживать прогресс.
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={onGoToManage}>
            Перейти к предметам
          </button>
        </section>
      ) : null}

      <section className="kpi-grid" aria-label="Сводка за неделю">
        <article className="kpi-card">
          <div className="kpi-head">
            <span className="kpi-label">За эту неделю</span>
            <span className="kpi-icon kpi-icon--indigo" aria-hidden="true">
              <IconClock size={16} />
            </span>
          </div>
          <div className="kpi-value">
            {stats.weekHours > 0 ? formatDuration(stats.weekHours) : "0 мин"}
          </div>
          <div className="kpi-meta">
            {stats.sessionCount > 0
              ? pluralizeRu(stats.sessionCount, "занятие", "занятия", "занятий")
              : "Пока нет записей"}
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <span className="kpi-label">Сегодня</span>
            <span className="kpi-icon kpi-icon--emerald" aria-hidden="true">
              <IconSpark size={16} />
            </span>
          </div>
          <div className="kpi-value">
            {stats.todayHours > 0 ? formatDuration(stats.todayHours) : "0 мин"}
          </div>
          <div className="kpi-meta">
            {stats.todayHours > 0 ? "Зафиксировано сегодня" : "Запустите таймер"}
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <span className="kpi-label">Активных дней</span>
            <span className="kpi-icon kpi-icon--amber" aria-hidden="true">
              <IconFlame size={16} />
            </span>
          </div>
          <div className="kpi-value">
            {stats.activeDaysCount}
            <span className="kpi-value-sub"> / 7</span>
          </div>
          <div className="kpi-week-dots" aria-hidden="true">
            {weekDays.map((day) => {
              const iso = toISODate(day);
              const active = stats.activeDates.has(iso);
              const isToday = iso === todayISO;
              return (
                <span
                  key={iso}
                  className={`kpi-day-bar ${active ? "is-active" : ""} ${isToday ? "is-today" : ""}`}
                />
              );
            })}
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <span className="kpi-label">
              {stats.topSubject ? "Главный предмет" : "Среднее освоение"}
            </span>
            <span className="kpi-icon kpi-icon--violet" aria-hidden="true">
              <IconAward size={16} />
            </span>
          </div>
          {stats.topSubject ? (
            <>
              <div className="kpi-value kpi-value--subject">
                <span
                  className="kpi-subject-dot"
                  style={{ background: stats.topSubject.subject.color }}
                  aria-hidden="true"
                />
                <span className="kpi-subject-name">{stats.topSubject.subject.name}</span>
              </div>
              <div className="kpi-meta">
                {formatDuration(stats.topSubject.hours)} ·{" "}
                {stats.weekHours > 0
                  ? `${Math.round((stats.topSubject.hours / stats.weekHours) * 100)}% недели`
                  : ""}
              </div>
            </>
          ) : (
            <>
              <div className="kpi-value">{stats.avgMastery}%</div>
              <div className="kpi-meta">
                {topics.length > 0
                  ? `По ${pluralizeRu(topics.length, "теме", "темам", "темам")}`
                  : "Добавьте темы"}
              </div>
            </>
          )}
        </article>
      </section>

      <StudyTimer
        subjects={subjects}
        topics={topics}
        onSaved={handleSaved}
        onTopicCreated={handleTopicCreated}
      />

      <section className="dashboard-section" aria-label="Недельное расписание">
        <PeriodHeader
          title={nav.title}
          isMobile={nav.isMobile}
          isCurrentPeriod={nav.isCurrentPeriod}
          weekDays={nav.weekDays}
          selectedDayISO={nav.selectedDayISO}
          todayISO={nav.todayISO}
          activeDates={stats.activeDates}
          onPrev={nav.prev}
          onToday={nav.today}
          onNext={nav.next}
          onSelectDay={nav.selectDay}
        />

        <WeekView
          days={nav.days}
          entries={entries}
          loading={loadingEntries}
          todayISO={todayISO}
          onAddClick={(date) => setModalState({ mode: "create", date })}
          onEntryClick={(entry) => setModalState({ mode: "edit", entry })}
        />
      </section>

      <HoursChart subjects={subjects} refreshKey={chartRefreshKey} />

      {modalState ? (
        <AddEntryModal
          state={modalState}
          subjects={subjects}
          topics={topics}
          onClose={() => setModalState(null)}
          onSaved={handleSaved}
          onTopicCreated={handleTopicCreated}
        />
      ) : null}
    </div>
  );
}
