import { useEffect, useId, useState } from "react";
import { api } from "../api/client";
import type { Subject, Topic } from "../types";
import { formatElapsed } from "../utils/duration";
import { toISODate } from "../utils/dates";
import TopicSelect from "./TopicSelect";
import ConfirmDialog from "./ConfirmDialog";
import TopicNotesSheet from "./TopicNotesSheet";
import { IconClock, IconMessage, IconPause, IconPlay, IconStop, IconX } from "./Icons";

const STORAGE_KEY = "study_tracker_timer";

type Status = "running" | "paused";

interface StoredTimer {
  subjectId: number;
  topicId: number;
  accumulatedMs: number;
  segmentStartedAt: number | null;
  status: Status;
}

function readStoredTimer(): StoredTimer | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      typeof parsed.subjectId === "number" &&
      typeof parsed.topicId === "number" &&
      typeof parsed.accumulatedMs === "number" &&
      (parsed.segmentStartedAt === null || typeof parsed.segmentStartedAt === "number") &&
      (parsed.status === "running" || parsed.status === "paused")
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredTimer(timer: StoredTimer | null) {
  try {
    if (timer) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(timer));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // localStorage unavailable — timer just won't survive a reload
  }
}

interface Props {
  subjects: Subject[];
  topics: Topic[];
  onSaved: () => void;
  onTopicCreated: (topic: Topic) => void;
}

export default function StudyTimer({ subjects, topics, onSaved, onTopicCreated }: Props) {
  const [subjectId, setSubjectId] = useState<number | "">("");
  const [topicId, setTopicId] = useState<number | "">("");
  const [status, setStatus] = useState<Status | "idle">("idle");
  const [accumulatedMs, setAccumulatedMs] = useState(0);
  const [segmentStartedAt, setSegmentStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);

  const subjectSelectId = useId();
  const topicSelectId = useId();

  useEffect(() => {
    const stored = readStoredTimer();
    if (stored) {
      setSubjectId(stored.subjectId);
      setTopicId(stored.topicId);
      setAccumulatedMs(stored.accumulatedMs);
      setSegmentStartedAt(stored.segmentStartedAt);
      setStatus(stored.status);
    }
  }, []);

  useEffect(() => {
    if (status !== "running") return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [status]);

  const running = status === "running";
  const paused = status === "paused";
  const active = running || paused;
  const elapsedMs = accumulatedMs + (running && segmentStartedAt ? now - segmentStartedAt : 0);

  const runningSubject = subjects.find((s) => s.id === subjectId);
  const runningTopic = topics.find((t) => t.id === topicId);

  function handleStart() {
    setError(null);
    if (!subjectId || !topicId) {
      setError("Выберите предмет и тему, чтобы запустить фокус-таймер");
      return;
    }
    const ts = Date.now();
    setStatus("running");
    setAccumulatedMs(0);
    setSegmentStartedAt(ts);
    setNow(ts);
    writeStoredTimer({
      subjectId,
      topicId,
      accumulatedMs: 0,
      segmentStartedAt: ts,
      status: "running",
    });
    // Automatically open the Telegram-style study notes chat for this topic!
    setNotesOpen(true);
  }

  function handlePause() {
    if (!running || !subjectId || !topicId) return;
    const ts = Date.now();
    const newAccumulated = accumulatedMs + (segmentStartedAt ? ts - segmentStartedAt : 0);
    setAccumulatedMs(newAccumulated);
    setSegmentStartedAt(null);
    setStatus("paused");
    writeStoredTimer({
      subjectId,
      topicId,
      accumulatedMs: newAccumulated,
      segmentStartedAt: null,
      status: "paused",
    });
  }

  function handleResume() {
    if (!paused || !subjectId || !topicId) return;
    const ts = Date.now();
    setSegmentStartedAt(ts);
    setStatus("running");
    setNow(ts);
    writeStoredTimer({
      subjectId,
      topicId,
      accumulatedMs,
      segmentStartedAt: ts,
      status: "running",
    });
  }

  function resetTimer() {
    setStatus("idle");
    setAccumulatedMs(0);
    setSegmentStartedAt(null);
    writeStoredTimer(null);
    setError(null);
    setConfirmCancelOpen(false);
    setNotesOpen(false);
  }

  function requestCancel() {
    if (elapsedMs >= 60_000) {
      setConfirmCancelOpen(true);
    } else {
      resetTimer();
    }
  }

  async function handleStop() {
    if (!active || !topicId) return;
    const finalMs =
      accumulatedMs + (running && segmentStartedAt ? Date.now() - segmentStartedAt : 0);
    const minutes = Math.round(finalMs / 60000);
    if (minutes < 1) {
      setNotesOpen(false);
      setError("Сессия короче 1 минуты — она не будет сохранена. Сбросьте или продолжайте.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.entries.create({
        topic_id: topicId as number,
        date: toISODate(new Date()),
        hours: Math.min(24, minutes / 60),
      });
      resetTimer();
      onSaved();
    } catch (err) {
      setNotesOpen(false);
      setError(err instanceof Error ? err.message : "Не удалось сохранить сессию");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className={`timer-bar ${running ? "is-running" : ""} ${paused ? "is-paused" : ""}`}
      aria-label="Таймер занятия"
    >
      {!active ? (
        <div className="timer-idle-row">
          <div className="timer-badge-label">
            <span className="timer-icon-wrap" aria-hidden="true">
              <IconClock size={16} />
            </span>
            <span>Фокус-таймер</span>
          </div>

          <div className="timer-selects">
            <select
              id={subjectSelectId}
              name="timer_subject"
              aria-label="Предмет для таймера"
              value={subjectId}
              disabled={subjects.length === 0}
              onChange={(e) => {
                setSubjectId(e.target.value ? Number(e.target.value) : "");
                setTopicId("");
                setError(null);
              }}
            >
              <option value="" disabled>
                {subjects.length === 0 ? "Нет предметов" : "Выберите предмет…"}
              </option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <TopicSelect
              id={topicSelectId}
              ariaLabel="Тема для таймера"
              subjectId={subjectId}
              topics={topics}
              value={topicId}
              onChange={(val) => {
                setTopicId(val);
                setError(null);
              }}
              onTopicCreated={onTopicCreated}
              placeholder="Выберите тему…"
              disabledPlaceholder="Сначала предмет"
            />
          </div>

          <button
            type="button"
            className="btn btn-dark timer-start-btn"
            onClick={handleStart}
            disabled={subjects.length === 0}
          >
            <IconPlay size={14} />
            <span>Старт</span>
          </button>
        </div>
      ) : (
        <div className="timer-active-row">
          <div className="timer-info">
            <span className={`timer-dot ${paused ? "is-paused" : ""}`} aria-hidden="true" />
            <div className="timer-meta">
              <span className="timer-label">
                {runningSubject?.name ?? "Предмет"}
                <span className="timer-sep" aria-hidden="true">
                  /
                </span>
                {runningTopic?.name ?? "Тема"}
              </span>
              <span className="timer-status-text">
                {paused ? "На паузе" : "Идёт учебная сессия"}
              </span>
            </div>
          </div>

          <div className="timer-clock" aria-live="off">
            {formatElapsed(elapsedMs)}
          </div>

          <div className="timer-actions">
            {runningSubject && runningTopic ? (
              <button
                type="button"
                className="btn btn-timer-secondary"
                onClick={() => setNotesOpen(true)}
                disabled={saving}
              >
                <IconMessage size={14} />
                <span>Конспект</span>
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-timer-ghost"
              onClick={requestCancel}
              disabled={saving}
              aria-label="Сбросить таймер"
              title="Сбросить"
            >
              <IconX size={15} />
              <span className="timer-btn-text">Сброс</span>
            </button>
            {running ? (
              <button
                type="button"
                className="btn btn-timer-secondary"
                onClick={handlePause}
                disabled={saving}
              >
                <IconPause size={14} />
                <span>Пауза</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-timer-secondary"
                onClick={handleResume}
                disabled={saving}
              >
                <IconPlay size={14} />
                <span>Продолжить</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleStop}
              disabled={saving}
            >
              <IconStop size={13} />
              <span>{saving ? "Сохраняем…" : "Завершить"}</span>
            </button>
          </div>
        </div>
      )}

      {error ? (
        <div className="form-error timer-error" role="alert" aria-live="polite">
          {error}
        </div>
      ) : null}

      {notesOpen && active && runningSubject && runningTopic ? (
        <TopicNotesSheet
          subject={runningSubject}
          topic={runningTopic}
          liveTimer={{
            status: status as "running" | "paused",
            elapsedMs,
            saving,
            onPause: handlePause,
            onResume: handleResume,
            onStop: handleStop,
          }}
          onClose={() => setNotesOpen(false)}
        />
      ) : null}

      {confirmCancelOpen ? (
        <ConfirmDialog
          title="Сбросить текущую сессию?"
          description={`Накопленное время (${formatElapsed(elapsedMs)}) будет потеряно без сохранения.`}
          confirmLabel="Сбросить"
          onConfirm={resetTimer}
          onCancel={() => setConfirmCancelOpen(false)}
        />
      ) : null}
    </section>
  );
}
