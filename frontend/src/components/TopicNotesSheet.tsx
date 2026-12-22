import { useEffect, useId, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { Subject, Topic, TopicNote } from "../types";
import { formatElapsed } from "../utils/duration";
import { prepareScreenshotDataUrl } from "../utils/imageUpload";
import { jumpToTextareaFromPreviewClick } from "../utils/previewCursorMap";
import MarkdownContent, {
  hasMarkdownSyntax,
  stripMarkdownForPreview,
} from "./MarkdownContent";
import MarkdownToolbar from "./MarkdownToolbar";
import MessageContextMenu, { type ContextMenuItem } from "./MessageContextMenu";
import SelectionFormatBar, {
  applyTextFormat,
  getShortcutFormatAction,
} from "./SelectionFormatBar";
import {
  IconBook,
  IconCheck,
  IconCode,
  IconCopy,
  IconEdit,
  IconExternalLink,
  IconImage,
  IconPaperclip,
  IconPause,
  IconPlay,
  IconSearch,
  IconSend,
  IconStop,
  IconTrash,
  IconX,
} from "./Icons";

const URL_RE = /(https?:\/\/[^\s<>()]+[^\s<>().,!?;:'")\]])/g;
const TIME_FMT = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" });
const DATE_GROUP_FMT = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
});
const LONG_PRESS_MS = 450;

function extractUrls(text: string): string[] {
  const matches = text.match(URL_RE);
  if (!matches) return [];
  return Array.from(new Set(matches));
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : TIME_FMT.format(d);
}

function dateGroupKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDateGroup(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return "Сегодня";
  }
  return DATE_GROUP_FMT.format(d);
}

function isMarkdownFile(file: File): boolean {
  const name = file.name.toLowerCase();
  return (
    name.endsWith(".md") ||
    name.endsWith(".markdown") ||
    name.endsWith(".txt") ||
    file.type === "text/markdown" ||
    file.type === "text/plain"
  );
}

export interface LiveTimerControls {
  status: "running" | "paused";
  elapsedMs: number;
  saving: boolean;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
}

interface Props {
  subject: Subject;
  topic: Topic;
  liveTimer?: LiveTimerControls;
  onNotesCountChange?: (topicId: number, count: number) => void;
  onClose: () => void;
}

export default function TopicNotesSheet({
  subject,
  topic,
  liveTimer,
  onNotesCountChange,
  onClose,
}: Props) {
  const [notes, setNotes] = useState<TopicNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [draft, setDraft] = useState("");
  const [mdMode, setMdMode] = useState(false);
  const [previewDraft, setPreviewDraft] = useState(false);
  const [previewDismissed, setPreviewDismissed] = useState(false);
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [attachedFileName, setAttachedFileName] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [rawSourceIds, setRawSourceIds] = useState<Set<number>>(() => new Set());
  const [dragOver, setDragOver] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ note: TopicNote; x: number; y: number } | null>(
    null
  );
  const [linkSignal, setLinkSignal] = useState(0);

  const titleId = useId();
  const composerId = useId();
  const searchId = useId();
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const savedDraftBeforeEditRef = useRef<string | null>(null);
  const savedImageBeforeEditRef = useRef<string | null>(null);
  const mdFileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const feedEndRef = useRef<HTMLDivElement>(null);
  const prevCountRef = useRef(0);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);

  function cancelLongPress() {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  }

  useEffect(() => {
    return () => cancelLongPress();
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.topicNotes
      .list(topic.id)
      .then((data) => {
        if (cancelled) return;
        setNotes(data);
        prevCountRef.current = data.length;
        onNotesCountChange?.(topic.id, data.length);
      })
      .catch(() => {
        if (!cancelled) setError("Не удалось загрузить конспект темы");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [topic.id, onNotesCountChange]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (contextMenu) {
        setContextMenu(null);
        return;
      }
      if (lightboxSrc) {
        setLightboxSrc(null);
        return;
      }
      if (editingId !== null) {
        setEditingId(null);
        setDraft(savedDraftBeforeEditRef.current ?? "");
        setPendingImage(savedImageBeforeEditRef.current ?? null);
        savedDraftBeforeEditRef.current = null;
        savedImageBeforeEditRef.current = null;
        return;
      }
      if (searchOpen) {
        setSearchOpen(false);
        setSearchQuery("");
        return;
      }
      onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [contextMenu, lightboxSrc, editingId, searchOpen, onClose]);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    const el = composerRef.current;
    if (!el || previewDraft) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [draft, mdMode, previewDraft]);

  useEffect(() => {
    if (!loading && notes.length > prevCountRef.current) {
      feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
    prevCountRef.current = notes.length;
  }, [notes.length, loading]);

  useEffect(() => {
    if (!loading) {
      feedEndRef.current?.scrollIntoView({ behavior: "auto", block: "end" });
    }
  }, [loading]);

  useEffect(() => {
    if (!draft.trim()) {
      setPreviewDismissed(false);
    }
  }, [draft]);

  const editingNote = useMemo(
    () => (editingId === null ? null : notes.find((n) => n.id === editingId) ?? null),
    [editingId, notes]
  );

  const showLivePreview =
    editingNote === null &&
    Boolean(draft.trim()) &&
    ((mdMode && previewDraft) || (hasMarkdownSyntax(draft) && !previewDismissed));

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((n) => n.content.toLowerCase().includes(q));
  }, [notes, searchQuery]);

  async function handleIncomingFile(file: File) {
    setError(null);
    if (file.type.startsWith("image/")) {
      try {
        const dataUrl = await prepareScreenshotDataUrl(file);
        setPendingImage(dataUrl);
        composerRef.current?.focus();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Не удалось обработать скриншот");
      }
      return;
    }

    if (isMarkdownFile(file)) {
      if (file.size > 512 * 1024) {
        setError("Файл .md слишком большой (максимум 512 КБ)");
        return;
      }
      try {
        const content = (await file.text()).trim();
        if (!content) {
          setError("Файл пустой");
          return;
        }
        setDraft((prev) => (prev.trim() ? `${prev.trim()}\n\n${content}` : content));
        setAttachedFileName(file.name);
        setMdMode(true);
        setPreviewDraft(false);
        composerRef.current?.focus();
      } catch {
        setError("Не удалось прочитать файл");
      }
      return;
    }

    setError("Поддерживаются изображения (скриншоты) и файлы .md / .txt");
  }

  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData?.items;
    if (items) {
      for (const item of Array.from(items)) {
        if (item.kind === "file") {
          const file = item.getAsFile();
          if (file && (file.type.startsWith("image/") || isMarkdownFile(file))) {
            e.preventDefault();
            handleIncomingFile(file);
            return;
          }
        }
      }
    }
  }

  function insertSnippet(snippet: string) {
    setDraft((prev) => (prev ? `${prev}${prev.endsWith("\n") ? "" : "\n"}${snippet}` : snippet));
    setPreviewDraft(false);
    composerRef.current?.focus();
  }

  function startEdit(note: TopicNote) {
    if (editingId === null) {
      savedDraftBeforeEditRef.current = draft;
      savedImageBeforeEditRef.current = pendingImage;
    }
    setEditingId(note.id);
    setDraft(note.content);
    setPendingImage(note.image_data ?? null);
    setPreviewDraft(false);
    setPreviewDismissed(false);
    setRawSourceIds((prev) => {
      if (!prev.has(note.id)) return prev;
      const next = new Set(prev);
      next.delete(note.id);
      return next;
    });
    requestAnimationFrame(() => {
      const el = composerRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(note.content.length, note.content.length);
      }
      document
        .querySelector('[data-editing-bubble="true"]')
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }

  function cancelEdit() {
    setEditingId(null);
    setDraft(savedDraftBeforeEditRef.current ?? "");
    setPendingImage(savedImageBeforeEditRef.current ?? null);
    savedDraftBeforeEditRef.current = null;
    savedImageBeforeEditRef.current = null;
  }

  async function handleSend() {
    const content = draft.trim();

    if (editingNote) {
      if ((!content && !pendingImage) || sending) return;
      const imageChanged = pendingImage !== (editingNote.image_data ?? null);
      if (content === editingNote.content && !imageChanged) {
        cancelEdit();
        return;
      }
      setSending(true);
      setError(null);
      try {
        const updated = await api.topicNotes.update(editingNote.id, {
          content,
          is_markdown: editingNote.is_markdown || hasMarkdownSyntax(content),
          ...(imageChanged ? { image_data: pendingImage } : {}),
        });
        setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
        cancelEdit();
        composerRef.current?.focus();
      } catch {
        setError("Не удалось сохранить изменения");
      } finally {
        setSending(false);
      }
      return;
    }

    if ((!content && !pendingImage) || sending) return;
    setSending(true);
    setError(null);
    try {
      const created = await api.topicNotes.create(topic.id, {
        content,
        is_markdown: mdMode || hasMarkdownSyntax(content),
        image_data: pendingImage,
      });
      setNotes((prev) => {
        const next = [...prev, created];
        onNotesCountChange?.(topic.id, next.length);
        return next;
      });
      setDraft("");
      setPendingImage(null);
      setAttachedFileName(null);
      setPreviewDraft(false);
      setPreviewDismissed(false);
      composerRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить заметку");
    } finally {
      setSending(false);
    }
  }

  function handleComposerKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const shortcut = getShortcutFormatAction(e);
    if (shortcut) {
      const el = e.currentTarget;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      if (end > start) {
        e.preventDefault();
        if (shortcut === "link") {
          setLinkSignal((n) => n + 1);
          return;
        }
        const res = applyTextFormat(draft, start, end, shortcut);
        setDraft(res.value);
        setPreviewDismissed(false);
        requestAnimationFrame(() => {
          el.focus();
          el.setSelectionRange(res.start, res.end);
        });
        return;
      }
    }

    if (mdMode) {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        handleSend();
      }
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  async function handleDelete(note: TopicNote) {
    if (editingId === note.id) {
      cancelEdit();
    }
    setNotes((prev) => {
      const next = prev.filter((n) => n.id !== note.id);
      onNotesCountChange?.(topic.id, next.length);
      return next;
    });
    try {
      await api.topicNotes.remove(note.id);
    } catch {
      setNotes((prev) => {
        const restored = [...prev, note].sort((a, b) => a.id - b.id);
        onNotesCountChange?.(topic.id, restored.length);
        return restored;
      });
      setError("Не удалось удалить заметку");
    }
  }

  function toggleRawSource(id: number) {
    setRawSourceIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleBubbleContextMenu(e: React.MouseEvent, note: TopicNote) {
    if (editingId === note.id) return;
    if ((e.target as HTMLElement).closest("a")) return;
    e.preventDefault();
    setContextMenu({ note, x: e.clientX, y: e.clientY });
  }

  function handleBubblePointerDown(e: React.PointerEvent, note: TopicNote) {
    if (editingId === note.id || e.pointerType === "mouse") return;
    if ((e.target as HTMLElement).closest("a, button")) return;
    cancelLongPress();
    const x = e.clientX;
    const y = e.clientY;
    longPressOriginRef.current = { x, y };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      setContextMenu({ note, x, y });
    }, LONG_PRESS_MS);
  }

  function handleBubblePointerMove(e: React.PointerEvent) {
    const origin = longPressOriginRef.current;
    if (!origin) return;
    if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 10) {
      cancelLongPress();
    }
  }

  const contextMenuItems: ContextMenuItem[] = useMemo(() => {
    if (!contextMenu) return [];
    const { note } = contextMenu;
    const isMd = note.is_markdown || hasMarkdownSyntax(note.content);
    const showRaw = rawSourceIds.has(note.id);
    const items: ContextMenuItem[] = [
      {
        id: "edit",
        label: "Редактировать",
        icon: <IconEdit size={15} />,
        onSelect: () => startEdit(note),
      },
    ];
    if (note.content) {
      items.push({
        id: "copy",
        label: "Копировать текст",
        icon: <IconCopy size={15} />,
        onSelect: () => {
          navigator.clipboard?.writeText(note.content).catch(() => {});
        },
      });
    }
    if (isMd && note.content) {
      items.push({
        id: "md-raw",
        label: showRaw ? "Показать превью Markdown" : "Показать исходник .md",
        icon: <IconCode size={15} />,
        onSelect: () => toggleRawSource(note.id),
      });
    }
    items.push({
      id: "delete",
      label: "Удалить",
      icon: <IconTrash size={15} />,
      danger: true,
      onSelect: () => handleDelete(note),
    });
    return items;
  }, [contextMenu, rawSourceIds]);

  return (
    <div className="chat-backdrop" onClick={onClose}>
      <div
        className={`chat-sheet chat-sheet--topic ${dragOver ? "is-drag-over" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!dragOver) setDragOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const file = e.dataTransfer?.files?.[0];
          if (file) handleIncomingFile(file);
        }}
      >
        <header className="chat-header">
          <div className="chat-header-main">
            <div
              className="chat-avatar"
              style={{ background: subject.color }}
              aria-hidden="true"
            >
              <IconBook size={18} />
            </div>
            <div className="chat-header-info">
              <h2 id={titleId} className="chat-title">
                {topic.name}
              </h2>
              <p className="chat-subtitle">
                {subject.name} ·{" "}
                {notes.length === 0
                  ? "ПКМ или зажатие — меню действий"
                  : `${notes.length} ${notes.length === 1 ? "запись" : notes.length < 5 ? "записи" : "записей"}`}
              </p>
            </div>
          </div>

          <div className="chat-header-actions">
            <button
              type="button"
              className={`icon-btn icon-btn--sm icon-btn--ghost ${searchOpen ? "is-active-icon" : ""}`}
              onClick={() => {
                setSearchOpen((prev) => {
                  if (prev) setSearchQuery("");
                  return !prev;
                });
              }}
              aria-label="Поиск по конспекту"
              aria-pressed={searchOpen}
              title="Поиск по конспекту"
            >
              <IconSearch size={16} />
            </button>
            <button
              type="button"
              className="icon-btn icon-btn--sm icon-btn--ghost"
              onClick={onClose}
              aria-label="Закрыть конспект темы"
              title="Закрыть (Esc)"
            >
              <IconX size={17} />
            </button>
          </div>
        </header>

        {liveTimer ? (
          <div className="chat-live-timer" aria-label="Активный таймер занятия">
            <div className="chat-live-timer-left">
              <span
                className={`timer-dot ${liveTimer.status === "paused" ? "is-paused" : ""}`}
                aria-hidden="true"
              />
              <span className="chat-live-timer-clock">
                {formatElapsed(liveTimer.elapsedMs)}
              </span>
              <span className="chat-live-timer-status">
                {liveTimer.status === "paused" ? "Пауза" : "Идёт сессия"}
              </span>
            </div>
            <div className="chat-live-timer-btns">
              {liveTimer.status === "running" ? (
                <button
                  type="button"
                  className="btn btn-sm btn-timer-secondary"
                  onClick={liveTimer.onPause}
                  disabled={liveTimer.saving}
                >
                  <IconPause size={12} />
                  <span>Пауза</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm btn-timer-secondary"
                  onClick={liveTimer.onResume}
                  disabled={liveTimer.saving}
                >
                  <IconPlay size={12} />
                  <span>Продолжить</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={liveTimer.onStop}
                disabled={liveTimer.saving}
              >
                <IconStop size={11} />
                <span>{liveTimer.saving ? "…" : "Завершить"}</span>
              </button>
            </div>
          </div>
        ) : null}

        {searchOpen ? (
          <div className="chat-search-bar">
            <IconSearch size={15} className="chat-search-icon" />
            <label htmlFor={searchId} className="sr-only">
              Поиск по конспекту темы
            </label>
            <input
              ref={searchRef}
              id={searchId}
              name="topic_note_search"
              type="search"
              autoComplete="off"
              className="chat-search-input"
              placeholder="Найти в конспекте…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery ? (
              <button
                type="button"
                className="icon-btn icon-btn--sm icon-btn--ghost"
                onClick={() => setSearchQuery("")}
                aria-label="Очистить поиск"
              >
                <IconX size={14} />
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="chat-feed">
          {loading ? (
            <div className="chat-empty" role="status" aria-live="polite">
              <p className="chat-empty-hint">Загрузка конспекта…</p>
            </div>
          ) : filteredNotes.length === 0 ? (
            <div className="chat-empty">
              <div
                className="chat-empty-icon"
                style={{ background: `${subject.color}1a`, color: subject.color }}
                aria-hidden="true"
              >
                <IconBook size={24} />
              </div>
              <p className="chat-empty-title">
                {searchQuery.trim()
                  ? "Ничего не найдено"
                  : `Конспект темы «${topic.name}»`}
              </p>
              <p className="chat-empty-hint">
                {searchQuery.trim()
                  ? "Попробуйте другой запрос"
                  : "Вставляйте скриншоты через Ctrl+V, перетаскивайте картинки или включайте кнопку MD. Правый клик (или зажатие) по сообщению открывает редактирование и удаление."}
              </p>
            </div>
          ) : (
            <div className="chat-messages-groups">
              {filteredNotes.map((note, idx) => {
                const prevKey = idx > 0 ? dateGroupKey(filteredNotes[idx - 1].created_at) : null;
                const currKey = dateGroupKey(note.created_at);
                const showDateDivider = currKey !== prevKey;

                const isEditing = editingId === note.id;
                const displayContent = isEditing ? draft : note.content;
                const displayImage = isEditing ? pendingImage : note.image_data;
                const isMd = note.is_markdown || hasMarkdownSyntax(displayContent);
                const showRaw = !isEditing && rawSourceIds.has(note.id);
                const isMenuTarget = contextMenu?.note.id === note.id;
                const urls = displayContent ? extractUrls(displayContent) : [];
                const timestamp = formatTime(note.created_at);

                return (
                  <div key={note.id} className="chat-msg-group">
                    {showDateDivider ? (
                      <div className="chat-date-divider">
                        <span className="chat-date-pill">{formatDateGroup(note.created_at)}</span>
                      </div>
                    ) : null}

                    <article
                      tabIndex={0}
                      data-editing-bubble={isEditing ? "true" : undefined}
                      className={`chat-bubble ${isMd ? "is-markdown" : ""} ${isMenuTarget ? "is-menu-target" : ""} ${isEditing ? "is-editing-target" : ""}`}
                      onContextMenu={(e) => handleBubbleContextMenu(e, note)}
                      onPointerDown={(e) => handleBubblePointerDown(e, note)}
                      onPointerMove={handleBubblePointerMove}
                      onPointerUp={cancelLongPress}
                      onPointerCancel={cancelLongPress}
                      onKeyDown={(e) => {
                        if (
                          !isEditing &&
                          (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10"))
                        ) {
                          e.preventDefault();
                          const rect = e.currentTarget.getBoundingClientRect();
                          setContextMenu({ note, x: rect.left + 24, y: rect.top + 24 });
                        }
                      }}
                    >
                      <div className="chat-bubble-content">
                        {displayImage ? (
                          <button
                            type="button"
                            className="chat-image-btn"
                            onClick={() => setLightboxSrc(displayImage)}
                            aria-label="Увеличить скриншот"
                          >
                            <img
                              src={displayImage}
                              alt="Скриншот из конспекта"
                              className="chat-image"
                              loading="lazy"
                            />
                          </button>
                        ) : null}

                        {displayContent || isEditing ? (
                          showRaw ? (
                            <pre className="md-raw-source">
                              <code>{displayContent}</code>
                            </pre>
                          ) : (
                            <div
                              className={`chat-bubble-text ${isEditing ? "is-live-edit-preview" : ""}`}
                              onClick={
                                isEditing
                                  ? (e) =>
                                      jumpToTextareaFromPreviewClick(
                                        e,
                                        draft,
                                        composerRef.current
                                      )
                                  : undefined
                              }
                              title={
                                isEditing
                                  ? "Нажмите на текст, чтобы поставить курсор в это место"
                                  : undefined
                              }
                            >
                              {isEditing && !displayContent.trim() ? (
                                <span className="chat-edit-empty">
                                  {displayImage ? "Без подписи…" : "Пустое сообщение…"}
                                </span>
                              ) : (
                                <MarkdownContent text={displayContent} />
                              )}
                            </div>
                          )
                        ) : null}

                        {!showRaw && urls.length > 0 ? (
                          <div className="chat-link-cards">
                            {urls.slice(0, 2).map((url) => (
                              <a
                                key={url}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="chat-link-card"
                              >
                                <div className="chat-link-card-body">
                                  <span className="chat-link-card-host">
                                    {getHostname(url)}
                                  </span>
                                  <span className="chat-link-card-url">{url}</span>
                                </div>
                                <IconExternalLink size={14} className="chat-link-card-ico" />
                              </a>
                            ))}
                          </div>
                        ) : null}
                      </div>

                      <div className="chat-bubble-meta-row">
                        {isEditing ? (
                          <span className="chat-editing-tag">Редактируется</span>
                        ) : null}
                        {isMd ? <span className="task-md-badge">MD</span> : null}
                        {timestamp ? (
                          <time className="chat-time" dateTime={note.created_at}>
                            {timestamp}
                          </time>
                        ) : null}
                      </div>
                    </article>
                  </div>
                );
              })}
            </div>
          )}
          <div ref={feedEndRef} />
        </div>

        {dragOver ? (
          <div className="chat-drop-overlay" aria-hidden="true">
            <div className="chat-drop-box">
              <IconImage size={28} />
              <span>Отпустите скриншот или .md файл, чтобы добавить в конспект</span>
            </div>
          </div>
        ) : null}

        <footer className="chat-composer-wrap">
          {error ? (
            <div className="form-error chat-file-error" role="alert" aria-live="polite">
              {error}
            </div>
          ) : null}

          {pendingImage ? (
            <div className="chat-pending-image-wrap">
              <img
                src={pendingImage}
                alt="Прикреплённый скриншот"
                className="chat-pending-thumb"
              />
              <div className="chat-pending-info">
                <span className="chat-pending-title">
                  {editingNote ? "Скриншот прикреплён к сообщению" : "Скриншот готов к отправке"}
                </span>
                <span className="chat-pending-sub">
                  {editingNote
                    ? "Можно заменить (Ctrl+V / кнопка фото), убрать или сохранить"
                    : "Можно добавить подпись или нажать «Отправить»"}
                </span>
              </div>
              <button
                type="button"
                className="icon-btn icon-btn--sm icon-btn--ghost"
                onClick={() => setPendingImage(null)}
                aria-label="Убрать скриншот"
              >
                <IconX size={15} />
              </button>
            </div>
          ) : null}

          {attachedFileName ? (
            <div className="chat-attached-chip">
              <IconCode size={13} />
              <span>Файл {attachedFileName}</span>
              <button
                type="button"
                className="chat-attached-clear"
                onClick={() => {
                  setAttachedFileName(null);
                  setDraft("");
                }}
                aria-label="Очистить загруженный файл"
              >
                <IconX size={13} />
              </button>
            </div>
          ) : null}

          {editingNote ? (
            <div className="chat-editing-banner" role="status">
              <div className="chat-editing-banner-ico" aria-hidden="true">
                <IconEdit size={15} />
              </div>
              <div className="chat-editing-banner-body">
                <span className="chat-editing-banner-title">Редактирование сообщения</span>
                <span className="chat-editing-banner-preview">
                  {stripMarkdownForPreview(editingNote.content) ||
                    editingNote.content ||
                    "Скриншот"}
                </span>
              </div>
              <button
                type="button"
                className="chat-editing-banner-close"
                onClick={cancelEdit}
                disabled={sending}
                aria-label="Отменить редактирование"
                title="Отменить (Esc)"
              >
                <IconX size={15} />
              </button>
            </div>
          ) : null}

          {showLivePreview ? (
            <div className="md-live-preview-card" aria-label="Предпросмотр перед отправкой">
              <div className="md-live-preview-head">
                <span>
                  Предпросмотр{" "}
                  <span className="md-live-preview-hint">· клик ставит курсор</span>
                </span>
                <button
                  type="button"
                  className="md-live-preview-close"
                  onClick={() => {
                    setPreviewDismissed(true);
                    setPreviewDraft(false);
                  }}
                  aria-label="Скрыть предпросмотр"
                  title="Скрыть предпросмотр"
                >
                  <IconX size={13} />
                </button>
              </div>
              <div
                className="md-live-preview-body"
                onClick={(e) =>
                  jumpToTextareaFromPreviewClick(e, draft, composerRef.current)
                }
              >
                <MarkdownContent text={draft} />
              </div>
            </div>
          ) : null}

          <SelectionFormatBar
            textareaRef={composerRef}
            value={draft}
            onChange={setDraft}
            onFormatApplied={() => setPreviewDismissed(false)}
            openLinkSignal={linkSignal}
          />

          {mdMode ? (
            <MarkdownToolbar
              previewMode={showLivePreview}
              hasDraft={Boolean(draft.trim())}
              onTogglePreview={() => {
                if (showLivePreview) {
                  setPreviewDismissed(true);
                  setPreviewDraft(false);
                } else {
                  setPreviewDismissed(false);
                  setPreviewDraft(true);
                }
              }}
              onInsertSnippet={(snippet) => {
                setPreviewDismissed(false);
                insertSnippet(snippet);
              }}
            />
          ) : null}

          <div className={`chat-composer ${mdMode ? "is-md-mode" : ""}`}>
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleIncomingFile(file);
                e.target.value = "";
              }}
            />
            <input
              ref={mdFileInputRef}
              type="file"
              accept=".md,.markdown,.txt,text/markdown,text/plain"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleIncomingFile(file);
                e.target.value = "";
              }}
            />

            <div className="chat-composer-tools">
              <button
                type="button"
                className="chat-attach-btn"
                onClick={() => imageInputRef.current?.click()}
                disabled={sending}
                aria-label="Прикрепить скриншот"
                title="Прикрепить скриншот (или Ctrl+V)"
              >
                <IconImage size={17} />
              </button>

              <button
                type="button"
                className="chat-attach-btn"
                onClick={() => mdFileInputRef.current?.click()}
                disabled={sending}
                aria-label="Загрузить .md файл"
                title="Открыть файл .md"
              >
                <IconPaperclip size={16} />
              </button>

              <button
                type="button"
                className={`chat-md-mode-btn ${mdMode ? "is-active" : ""}`}
                onClick={() => {
                  setMdMode((prev) => {
                    if (prev) setPreviewDraft(false);
                    return !prev;
                  });
                  composerRef.current?.focus();
                }}
                aria-pressed={mdMode}
                title={
                  mdMode
                    ? "Выключить режим Markdown"
                    : "Включить режим Markdown (.md) для вставки форматированного текста и кода"
                }
              >
                MD
              </button>
            </div>

            <label htmlFor={composerId} className="sr-only">
              Написать заметку, Markdown или вставить скриншот
            </label>
            <textarea
              ref={composerRef}
              id={composerId}
              name="topic_note_message"
              rows={1}
              autoComplete="off"
              className={`chat-composer-input ${mdMode ? "is-mono" : ""}`}
              placeholder={
                mdMode
                  ? "Режим Markdown: вставьте .md текст…"
                  : "Заметка, ссылка или скриншот…"
              }
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleComposerKeyDown}
              onPaste={handlePaste}
              disabled={sending}
            />

            <button
              type="button"
              className="chat-send-btn"
              onClick={handleSend}
              disabled={(!draft.trim() && !pendingImage) || sending}
              aria-label={editingNote ? "Сохранить изменения" : "Отправить в конспект"}
              title={
                editingNote
                  ? mdMode
                    ? "Сохранить (Ctrl+Enter)"
                    : "Сохранить (Enter)"
                  : mdMode
                    ? "Отправить (Ctrl+Enter)"
                    : "Отправить (Enter)"
              }
            >
              {editingNote ? <IconCheck size={17} strokeWidth={2.4} /> : <IconSend size={16} />}
            </button>
          </div>
        </footer>
      </div>

      {contextMenu ? (
        <MessageContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenuItems}
          onClose={() => setContextMenu(null)}
        />
      ) : null}

      {lightboxSrc ? (
        <div
          className="lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Просмотр скриншота"
          onClick={(e) => {
            e.stopPropagation();
            setLightboxSrc(null);
          }}
        >
          <button
            type="button"
            className="lightbox-close"
            onClick={() => setLightboxSrc(null)}
            aria-label="Закрыть просмотр"
          >
            <IconX size={20} />
          </button>
          <img
            src={lightboxSrc}
            alt="Увеличенный скриншот"
            className="lightbox-img"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      ) : null}
    </div>
  );
}
