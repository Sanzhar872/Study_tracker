import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { api } from "../api/client";
import type { Subject, Topic } from "../types";
import { masteryTier } from "../utils/mastery";
import ConfirmDialog from "./ConfirmDialog";
import TopicNotesSheet from "./TopicNotesSheet";
import { IconCheck, IconEdit, IconMessage, IconPlus, IconTrash, IconX } from "./Icons";

const COLOR_SWATCHES = [
  "#8774E1", // Telegram Lavender
  "#E19B5C", // Telegram Warm Amber
  "#5FB878", // Soft Sage Green
  "#5EA8D8", // Soft Sky
  "#E56B6F", // Muted Coral
  "#C882B4", // Dusty Rose
  "#56B6C2", // Soft Cyan
  "#D1B45B", // Muted Gold
];

const MASTERY_PRESETS = [0, 25, 50, 75, 100];

type DeleteTarget =
  | { kind: "subject"; subject: Subject }
  | { kind: "topic"; topic: Topic };

export default function SubjectManager() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newSubjectName, setNewSubjectName] = useState("");
  const [newSubjectColor, setNewSubjectColor] = useState(COLOR_SWATCHES[0]);
  const [newTopicName, setNewTopicName] = useState("");
  const [addingSubject, setAddingSubject] = useState(false);
  const [addingTopic, setAddingTopic] = useState(false);

  // Inline editing state (no window.prompt!)
  const [editingSubjectId, setEditingSubjectId] = useState<number | null>(null);
  const [editSubjectName, setEditSubjectName] = useState("");
  const [editSubjectColor, setEditSubjectColor] = useState(COLOR_SWATCHES[0]);

  const [editingTopicId, setEditingTopicId] = useState<number | null>(null);
  const [editTopicName, setEditTopicName] = useState("");

  // Accessible confirmation dialog (no window.confirm!)
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Saved topic notes chat & counts
  const [noteCounts, setNoteCounts] = useState<Record<number, number>>({});
  const [activeNotesTopic, setActiveNotesTopic] = useState<Topic | null>(null);

  const newSubjectInputId = useId();
  const newTopicInputId = useId();

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.subjects.list(), api.topics.list(), api.topicNotes.counts()])
      .then(([subjData, topicData, counts]) => {
        if (cancelled) return;
        setSubjects(subjData);
        setTopics(topicData);
        const normalized: Record<number, number> = {};
        for (const [k, v] of Object.entries(counts)) {
          normalized[Number(k)] = v;
        }
        setNoteCounts(normalized);
        if (subjData.length > 0) {
          setSelectedSubjectId((prev) => prev ?? subjData[0].id);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Не удалось загрузить предметы и темы");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleNotesCountChange = useCallback((topicId: number, count: number) => {
    setNoteCounts((prev) => ({ ...prev, [topicId]: count }));
  }, []);

  const topicsBySubject = useMemo(() => {
    const map = new Map<number, Topic[]>();
    for (const topic of topics) {
      const list = map.get(topic.subject_id);
      if (list) {
        list.push(topic);
      } else {
        map.set(topic.subject_id, [topic]);
      }
    }
    return map;
  }, [topics]);

  const selectedSubject = subjects.find((s) => s.id === selectedSubjectId) ?? null;
  const subjectTopics = selectedSubjectId ? topicsBySubject.get(selectedSubjectId) ?? [] : [];

  async function handleAddSubject(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newSubjectName.trim();
    if (!trimmed || addingSubject) return;
    setError(null);
    setAddingSubject(true);
    try {
      const created = await api.subjects.create({
        name: trimmed,
        color: newSubjectColor,
      });
      setNewSubjectName("");
      const nextColorIndex = (subjects.length + 1) % COLOR_SWATCHES.length;
      setNewSubjectColor(COLOR_SWATCHES[nextColorIndex]);
      setSubjects((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedSubjectId(created.id);
    } catch {
      setError("Не удалось создать предмет");
    } finally {
      setAddingSubject(false);
    }
  }

  function startEditSubject(subject: Subject) {
    setEditingSubjectId(subject.id);
    setEditSubjectName(subject.name);
    setEditSubjectColor(subject.color);
  }

  async function saveEditSubject(subject: Subject) {
    const trimmed = editSubjectName.trim();
    if (!trimmed) return;
    setError(null);
    try {
      const updated = await api.subjects.update(subject.id, {
        name: trimmed,
        color: editSubjectColor,
      });
      setSubjects((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setEditingSubjectId(null);
    } catch {
      setError("Не удалось обновить предмет");
    }
  }

  async function handleAddTopic(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newTopicName.trim();
    if (!selectedSubjectId || !trimmed || addingTopic) return;
    setError(null);
    setAddingTopic(true);
    try {
      const created = await api.topics.create({
        subject_id: selectedSubjectId,
        name: trimmed,
      });
      setNewTopicName("");
      setTopics((prev) => [...prev, created]);
    } catch {
      setError("Не удалось добавить тему");
    } finally {
      setAddingTopic(false);
    }
  }

  function startEditTopic(topic: Topic) {
    setEditingTopicId(topic.id);
    setEditTopicName(topic.name);
  }

  async function saveEditTopic(topic: Topic) {
    const trimmed = editTopicName.trim();
    if (!trimmed) return;
    setError(null);
    try {
      const updated = await api.topics.update(topic.id, { name: trimmed });
      setTopics((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setEditingTopicId(null);
    } catch {
      setError("Не удалось переименовать тему");
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      if (deleteTarget.kind === "subject") {
        const id = deleteTarget.subject.id;
        await api.subjects.remove(id);
        setSubjects((prev) => {
          const next = prev.filter((s) => s.id !== id);
          if (selectedSubjectId === id) {
            setSelectedSubjectId(next[0]?.id ?? null);
          }
          return next;
        });
        setTopics((prev) => prev.filter((t) => t.subject_id !== id));
      } else {
        const id = deleteTarget.topic.id;
        await api.topics.remove(id);
        setTopics((prev) => prev.filter((t) => t.id !== id));
      }
      setDeleteTarget(null);
    } catch {
      setError("Не удалось удалить элемент");
    } finally {
      setDeleting(false);
    }
  }

  function handleMasteryDrag(topicId: number, value: number) {
    setTopics((prev) => prev.map((t) => (t.id === topicId ? { ...t, mastery: value } : t)));
  }

  async function commitMastery(topicId: number, value: number) {
    try {
      await api.topics.update(topicId, { mastery: value });
    } catch {
      setError("Не удалось сохранить уровень освоения");
    }
  }

  if (loading) {
    return (
      <div className="manage-loading" role="status" aria-live="polite">
        Загрузка предметов…
      </div>
    );
  }

  return (
    <>
      {error ? (
        <div className="form-error" role="alert" aria-live="polite">
          {error}
        </div>
      ) : null}

      <div className="manage-page">
        <section className="surface-card panel" aria-label="Список предметов">
          <div className="panel-header">
            <h2 className="section-title">Предметы</h2>
            <span className="panel-count">{subjects.length}</span>
          </div>

          <ul className="subject-list">
            {subjects.map((s) => {
              const count = topicsBySubject.get(s.id)?.length ?? 0;
              const isSelected = s.id === selectedSubjectId;
              const isEditing = editingSubjectId === s.id;

              if (isEditing) {
                return (
                  <li key={s.id} className="subject-row is-editing">
                    <div className="subject-edit-form">
                      <input
                        type="color"
                        aria-label="Цвет предмета"
                        className="color-picker-native"
                        value={editSubjectColor}
                        onChange={(e) => setEditSubjectColor(e.target.value)}
                      />
                      <input
                        type="text"
                        autoComplete="off"
                        aria-label="Новое название предмета"
                        className="inline-edit-input"
                        value={editSubjectName}
                        onChange={(e) => setEditSubjectName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") saveEditSubject(s);
                          if (e.key === "Escape") setEditingSubjectId(null);
                        }}
                      />
                      <button
                        type="button"
                        className="icon-btn icon-btn--sm icon-btn--accent"
                        onClick={() => saveEditSubject(s)}
                        aria-label="Сохранить предмет"
                        title="Сохранить"
                      >
                        <IconCheck size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--sm"
                        onClick={() => setEditingSubjectId(null)}
                        aria-label="Отменить редактирование"
                        title="Отмена"
                      >
                        <IconX size={14} />
                      </button>
                    </div>
                  </li>
                );
              }

              return (
                <li key={s.id} className={`subject-row ${isSelected ? "is-selected" : ""}`}>
                  <button
                    type="button"
                    className="subject-select-btn"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedSubjectId(s.id)}
                  >
                    <span
                      className="color-dot"
                      style={{ background: s.color }}
                      aria-hidden="true"
                    />
                    <span className="subject-row-name">{s.name}</span>
                    <span className="subject-topic-count">{count}</span>
                  </button>
                  <div className="row-actions">
                    <button
                      type="button"
                      className="icon-btn icon-btn--sm icon-btn--ghost"
                      onClick={() => startEditSubject(s)}
                      aria-label={`Редактировать предмет «${s.name}»`}
                      title="Редактировать"
                    >
                      <IconEdit size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn--sm icon-btn--ghost icon-btn--danger"
                      onClick={() => setDeleteTarget({ kind: "subject", subject: s })}
                      aria-label={`Удалить предмет «${s.name}»`}
                      title="Удалить"
                    >
                      <IconTrash size={14} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {subjects.length === 0 ? (
            <div className="empty-hint">Пока нет предметов. Создайте первый ниже.</div>
          ) : null}

          <form className="subject-create-form" onSubmit={handleAddSubject}>
            <div className="swatch-row" role="radiogroup" aria-label="Цвет нового предмета">
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  role="radio"
                  aria-checked={newSubjectColor.toLowerCase() === swatch.toLowerCase()}
                  aria-label={`Цвет ${swatch}`}
                  className={`color-swatch ${
                    newSubjectColor.toLowerCase() === swatch.toLowerCase() ? "is-active" : ""
                  }`}
                  style={{ background: swatch }}
                  onClick={() => setNewSubjectColor(swatch)}
                />
              ))}
              <label className="color-swatch-custom" title="Свой цвет">
                <input
                  type="color"
                  aria-label="Выбрать произвольный цвет"
                  value={newSubjectColor}
                  onChange={(e) => setNewSubjectColor(e.target.value)}
                />
                <span aria-hidden="true">+</span>
              </label>
            </div>

            <div className="inline-form">
              <label htmlFor={newSubjectInputId} className="sr-only">
                Название предмета
              </label>
              <input
                id={newSubjectInputId}
                name="subject_name"
                type="text"
                autoComplete="off"
                placeholder="Название предмета…"
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!newSubjectName.trim() || addingSubject}
              >
                <IconPlus size={15} />
                <span>{addingSubject ? "…" : "Добавить"}</span>
              </button>
            </div>
          </form>
        </section>

        <section className="surface-card panel" aria-label="Темы выбранного предмета">
          <div className="panel-header">
            <h2 className="section-title">
              {selectedSubject ? (
                <span className="panel-title-with-dot">
                  <span
                    className="color-dot"
                    style={{ background: selectedSubject.color }}
                    aria-hidden="true"
                  />
                  <span>Темы — {selectedSubject.name}</span>
                </span>
              ) : (
                "Темы"
              )}
            </h2>
            {selectedSubject ? <span className="panel-count">{subjectTopics.length}</span> : null}
          </div>

          {!selectedSubject ? (
            <div className="empty-hint">Выберите предмет, чтобы управлять его темами.</div>
          ) : (
            <>
              <ul className="topic-list">
                {subjectTopics.map((t) => {
                  const tier = masteryTier(t.mastery);
                  const isEditing = editingTopicId === t.id;
                  return (
                    <li key={t.id} className="topic-card">
                      <div className="topic-row-top">
                        {isEditing ? (
                          <div className="subject-edit-form">
                            <input
                              type="text"
                              autoComplete="off"
                              aria-label="Новое название темы"
                              className="inline-edit-input"
                              value={editTopicName}
                              onChange={(e) => setEditTopicName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") saveEditTopic(t);
                                if (e.key === "Escape") setEditingTopicId(null);
                              }}
                            />
                            <button
                              type="button"
                              className="icon-btn icon-btn--sm icon-btn--accent"
                              onClick={() => saveEditTopic(t)}
                              aria-label="Сохранить тему"
                            >
                              <IconCheck size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn icon-btn--sm"
                              onClick={() => setEditingTopicId(null)}
                              aria-label="Отменить редактирование"
                            >
                              <IconX size={14} />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="topic-row-name">{t.name}</span>
                            <div className="row-actions">
                              <button
                                type="button"
                                className={`topic-notes-btn ${(noteCounts[t.id] ?? 0) > 0 ? "has-notes" : ""}`}
                                onClick={() => setActiveNotesTopic(t)}
                                title="Открыть конспект и скриншоты темы"
                              >
                                <IconMessage size={13} />
                                <span>Конспект</span>
                                {(noteCounts[t.id] ?? 0) > 0 ? (
                                  <span className="topic-notes-count">{noteCounts[t.id]}</span>
                                ) : null}
                              </button>
                              <span
                                className="mastery-badge"
                                style={{ color: tier.color, background: tier.bg }}
                              >
                                {tier.label} · {t.mastery}%
                              </span>
                              <button
                                type="button"
                                className="icon-btn icon-btn--sm icon-btn--ghost"
                                onClick={() => startEditTopic(t)}
                                aria-label={`Переименовать тему «${t.name}»`}
                                title="Переименовать"
                              >
                                <IconEdit size={14} />
                              </button>
                              <button
                                type="button"
                                className="icon-btn icon-btn--sm icon-btn--ghost icon-btn--danger"
                                onClick={() => setDeleteTarget({ kind: "topic", topic: t })}
                                aria-label={`Удалить тему «${t.name}»`}
                                title="Удалить"
                              >
                                <IconTrash size={14} />
                              </button>
                            </div>
                          </>
                        )}
                      </div>

                      <div className="mastery-controls">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={t.mastery}
                          aria-label={`Освоение темы «${t.name}»`}
                          className="mastery-slider"
                          style={
                            {
                              "--mastery-color": tier.color,
                              background: `linear-gradient(to right, ${tier.color} ${t.mastery}%, var(--border-strong) ${t.mastery}%)`,
                            } as React.CSSProperties
                          }
                          onChange={(e) => handleMasteryDrag(t.id, Number(e.target.value))}
                          onMouseUp={(e) =>
                            commitMastery(t.id, Number((e.target as HTMLInputElement).value))
                          }
                          onTouchEnd={(e) =>
                            commitMastery(t.id, Number((e.target as HTMLInputElement).value))
                          }
                          onKeyUp={(e) =>
                            commitMastery(t.id, Number((e.target as HTMLInputElement).value))
                          }
                        />
                        <div className="mastery-presets" role="group" aria-label="Быстрый процент освоения">
                          {MASTERY_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              className={`mastery-step-btn ${t.mastery === preset ? "is-active" : ""}`}
                              onClick={() => {
                                handleMasteryDrag(t.id, preset);
                                commitMastery(t.id, preset);
                              }}
                            >
                              {preset}%
                            </button>
                          ))}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {subjectTopics.length === 0 ? (
                <div className="empty-hint">
                  В этом предмете пока нет тем. Добавьте первую ниже.
                </div>
              ) : null}

              <form className="inline-form" onSubmit={handleAddTopic}>
                <label htmlFor={newTopicInputId} className="sr-only">
                  Название темы
                </label>
                <input
                  id={newTopicInputId}
                  name="topic_name"
                  type="text"
                  autoComplete="off"
                  placeholder="Название новой темы…"
                  value={newTopicName}
                  onChange={(e) => setNewTopicName(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!newTopicName.trim() || addingTopic}
                >
                  <IconPlus size={15} />
                  <span>{addingTopic ? "…" : "Добавить"}</span>
                </button>
              </form>
            </>
          )}
        </section>
      </div>

      {activeNotesTopic && selectedSubject ? (
        <TopicNotesSheet
          subject={selectedSubject}
          topic={activeNotesTopic}
          onNotesCountChange={handleNotesCountChange}
          onClose={() => setActiveNotesTopic(null)}
        />
      ) : null}

      {deleteTarget ? (
        <ConfirmDialog
          title={
            deleteTarget.kind === "subject"
              ? `Удалить предмет «${deleteTarget.subject.name}»?`
              : `Удалить тему «${deleteTarget.topic.name}»?`
          }
          description={
            deleteTarget.kind === "subject"
              ? "Предмет будет удалён вместе со всеми его темами и учебными записями."
              : "Тема будет удалена вместе со всеми связанными учебными записями."
          }
          confirmLabel="Удалить"
          loading={deleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}
    </>
  );
}
