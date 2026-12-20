import { useEffect, useId, useState } from "react";
import { api } from "../api/client";
import type { EntryWithContext, Subject, Topic } from "../types";
import { formatFullDay, parseISODate } from "../utils/dates";
import TopicSelect from "./TopicSelect";
import ConfirmDialog from "./ConfirmDialog";
import { IconTrash, IconX } from "./Icons";

type ModalState =
  | { mode: "create"; date: string }
  | { mode: "edit"; entry: EntryWithContext };

interface Props {
  state: ModalState;
  subjects: Subject[];
  topics: Topic[];
  onClose: () => void;
  onSaved: () => void;
  onTopicCreated: (topic: Topic) => void;
}

const DURATION_PRESETS = [
  { label: "15 мин", h: "0", m: "15" },
  { label: "30 мин", h: "0", m: "30" },
  { label: "1 ч", h: "1", m: "0" },
  { label: "1.5 ч", h: "1", m: "30" },
  { label: "2 ч", h: "2", m: "0" },
];

export default function AddEntryModal({
  state,
  subjects,
  topics,
  onClose,
  onSaved,
  onTopicCreated,
}: Props) {
  const isEdit = state.mode === "edit";
  const initialEntry = isEdit ? state.entry : null;
  const entryDateISO = isEdit ? state.entry.date : state.date;
  const parsedDate = parseISODate(entryDateISO);

  const [subjectId, setSubjectId] = useState<number | "">(
    initialEntry?.topic.subject_id ?? (subjects.length === 1 ? subjects[0].id : "")
  );
  const [topicId, setTopicId] = useState<number | "">(initialEntry?.topic_id ?? "");
  const initialWholeHours = initialEntry ? Math.floor(initialEntry.hours) : null;
  const [hoursPart, setHoursPart] = useState<string>(
    initialWholeHours !== null ? String(initialWholeHours) : ""
  );
  const [minutesPart, setMinutesPart] = useState<string>(
    initialEntry
      ? String(Math.round((initialEntry.hours - initialWholeHours!) * 60))
      : ""
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const titleId = useId();
  const subjectFieldId = useId();
  const topicFieldId = useId();
  const hoursFieldId = useId();
  const minutesFieldId = useId();

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !saving && !confirmDelete) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, saving, confirmDelete]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const h = hoursPart.trim() === "" ? 0 : parseInt(hoursPart, 10);
    const m = minutesPart.trim() === "" ? 0 : parseInt(minutesPart, 10);
    if (!topicId) {
      setError("Выберите или создайте тему занятия");
      return;
    }
    if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || m < 0 || m > 59) {
      setError("Укажите корректные часы и минуты (минуты от 0 до 59)");
      return;
    }
    const hoursNum = h + m / 60;
    if (hoursNum <= 0 || hoursNum > 24) {
      setError("Длительность должна быть больше 0 и не больше 24 часов");
      return;
    }

    setSaving(true);
    try {
      if (state.mode === "create") {
        await api.entries.create({
          topic_id: topicId as number,
          date: state.date,
          hours: hoursNum,
        });
      } else {
        await api.entries.update(state.entry.id, {
          topic_id: topicId as number,
          hours: hoursNum,
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить запись");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteConfirmed() {
    if (state.mode !== "edit") return;
    setSaving(true);
    try {
      await api.entries.remove(state.entry.id);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось удалить запись");
      setSaving(false);
      setConfirmDelete(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h3 id={titleId} className="modal-title">
              {isEdit ? "Редактировать запись" : "Новая учебная запись"}
            </h3>
            {parsedDate ? <p className="modal-subtitle">{formatFullDay(parsedDate)}</p> : null}
          </div>
          <button
            type="button"
            className="icon-btn icon-btn--ghost"
            onClick={onClose}
            disabled={saving}
            aria-label="Закрыть окно"
          >
            <IconX size={17} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="form-field">
            <label htmlFor={subjectFieldId}>Предмет</label>
            <select
              id={subjectFieldId}
              name="entry_subject"
              value={subjectId}
              onChange={(e) => {
                setSubjectId(e.target.value ? Number(e.target.value) : "");
                setTopicId("");
              }}
              required
            >
              <option value="" disabled>
                Выберите предмет…
              </option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label htmlFor={topicFieldId}>Тема</label>
            <TopicSelect
              id={topicFieldId}
              subjectId={subjectId}
              topics={topics}
              value={topicId}
              onChange={setTopicId}
              onTopicCreated={onTopicCreated}
              placeholder="Выберите тему…"
              disabledPlaceholder="Сначала выберите предмет"
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor={hoursFieldId}>Длительность</label>
            <div className="duration-presets" role="group" aria-label="Быстрый выбор времени">
              {DURATION_PRESETS.map((preset) => {
                const active =
                  (hoursPart || "0") === preset.h && (minutesPart || "0") === preset.m;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    className={`preset-pill ${active ? "is-active" : ""}`}
                    onClick={() => {
                      setHoursPart(preset.h);
                      setMinutesPart(preset.m);
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="time-input-row">
              <div className="time-input-group">
                <input
                  id={hoursFieldId}
                  name="hours"
                  type="number"
                  inputMode="numeric"
                  autoComplete="off"
                  step="1"
                  min="0"
                  max="24"
                  placeholder="0"
                  value={hoursPart}
                  onChange={(e) => setHoursPart(e.target.value)}
                />
                <span className="time-input-unit">ч</span>
              </div>
              <div className="time-input-group">
                <input
                  id={minutesFieldId}
                  name="minutes"
                  aria-label="Минуты"
                  type="number"
                  inputMode="numeric"
                  autoComplete="off"
                  step="5"
                  min="0"
                  max="59"
                  placeholder="0"
                  value={minutesPart}
                  onChange={(e) => setMinutesPart(e.target.value)}
                />
                <span className="time-input-unit">мин</span>
              </div>
            </div>
          </div>

          {error ? (
            <div className="form-error" role="alert" aria-live="polite">
              {error}
            </div>
          ) : null}

          <div className="modal-actions">
            <div>
              {isEdit ? (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => setConfirmDelete(true)}
                  disabled={saving}
                >
                  <IconTrash size={15} />
                  <span>Удалить</span>
                </button>
              ) : null}
            </div>
            <div className="modal-actions-group">
              <button type="button" className="btn" onClick={onClose} disabled={saving}>
                Отмена
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? "Сохраняем…" : isEdit ? "Сохранить" : "Добавить"}
              </button>
            </div>
          </div>
        </form>
      </div>

      {confirmDelete && isEdit ? (
        <ConfirmDialog
          title="Удалить запись?"
          description={`Запись по теме «${state.entry.topic.name}» будет удалена без возможности восстановления.`}
          confirmLabel="Удалить запись"
          loading={saving}
          onConfirm={handleDeleteConfirmed}
          onCancel={() => setConfirmDelete(false)}
        />
      ) : null}
    </div>
  );
}
