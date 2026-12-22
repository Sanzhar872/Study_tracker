import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Task } from "../types";
import { formatFullDay } from "../utils/dates";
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
  IconBookmark,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCode,
  IconCopy,
  IconEdit,
  IconExternalLink,
  IconPaperclip,
  IconSearch,
  IconSend,
  IconTrash,
  IconX,
} from "./Icons";

const URL_RE = /(https?:\/\/[^\s<>()]+[^\s<>().,!?;:'")\]])/g;
const TIME_FMT = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" });
const DAY_PILL_FMT = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" });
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

function formatMessageTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return TIME_FMT.format(d);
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

interface Props {
  date: Date;
  isToday: boolean;
  tasks: Task[];
  canPrev: boolean;
  canNext: boolean;
  onPrevDay: () => void;
  onNextDay: () => void;
  onAdd: (text: string) => Promise<void>;
  onUpdateText: (task: Task, text: string) => Promise<void>;
  onToggle: (task: Task) => void;
  onDelete: (task: Task) => void;
  onClose: () => void;
}

export default function DayChatSheet({
  date,
  isToday,
  tasks,
  canPrev,
  canNext,
  onPrevDay,
  onNextDay,
  onAdd,
  onUpdateText,
  onToggle,
  onDelete,
  onClose,
}: Props) {
  const [draft, setDraft] = useState("");
  const [mdMode, setMdMode] = useState(false);
  const [previewDraft, setPreviewDraft] = useState(false);
  const [previewDismissed, setPreviewDismissed] = useState(false);
  const [attachedFileName, setAttachedFileName] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [rawSourceIds, setRawSourceIds] = useState<Set<number>>(() => new Set());
  const [dragOver, setDragOver] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ task: Task; x: number; y: number } | null>(null);
  const [linkSignal, setLinkSignal] = useState(0);

  const titleId = useId();
  const composerId = useId();
  const searchId = useId();
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const savedDraftBeforeEditRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const feedEndRef = useRef<HTMLDivElement>(null);
  const prevCountRef = useRef(tasks.length);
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
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (contextMenu) {
        setContextMenu(null);
        return;
      }
      if (editingId !== null) {
        setEditingId(null);
        setDraft(savedDraftBeforeEditRef.current ?? "");
        savedDraftBeforeEditRef.current = null;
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
  }, [contextMenu, editingId, searchOpen, onClose]);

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
    if (tasks.length > prevCountRef.current) {
      feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
    prevCountRef.current = tasks.length;
  }, [tasks.length]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "auto", block: "end" });
    if (savedDraftBeforeEditRef.current !== null) {
      setDraft(savedDraftBeforeEditRef.current);
      savedDraftBeforeEditRef.current = null;
    }
    setEditingId(null);
    setContextMenu(null);
    setSearchQuery("");
    setFileError(null);
  }, [date]);

  useEffect(() => {
    if (!draft.trim()) {
      setPreviewDismissed(false);
    }
  }, [draft]);

  const editingTask = useMemo(
    () => (editingId === null ? null : tasks.find((t) => t.id === editingId) ?? null),
    [editingId, tasks]
  );

  const showLivePreview =
    editingTask === null &&
    Boolean(draft.trim()) &&
    ((mdMode && previewDraft) || (hasMarkdownSyntax(draft) && !previewDismissed));
  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tasks;
    return tasks.filter((t) => t.text.toLowerCase().includes(q));
  }, [tasks, searchQuery]);

  const doneCount = useMemo(
    () => tasks.reduce((acc, t) => acc + (t.done ? 1 : 0), 0),
    [tasks]
  );

  async function importMarkdownFile(file: File) {
    setFileError(null);
    if (!isMarkdownFile(file)) {
      setFileError("Поддерживаются текстовые файлы .md, .markdown и .txt");
      return;
    }
    if (file.size > 512 * 1024) {
      setFileError("Файл слишком большой (максимум 512 КБ)");
      return;
    }
    try {
      const content = (await file.text()).trim();
      if (!content) {
        setFileError("Файл пустой");
        return;
      }
      setDraft((prev) => (prev.trim() ? `${prev.trim()}\n\n${content}` : content));
      setAttachedFileName(file.name);
      setMdMode(true);
      setPreviewDraft(false);
      composerRef.current?.focus();
    } catch {
      setFileError("Не удалось прочитать файл");
    }
  }

  function cancelEdit() {
    setEditingId(null);
    setDraft(savedDraftBeforeEditRef.current ?? "");
    savedDraftBeforeEditRef.current = null;
  }

  async function handleSend() {
    const value = draft.trim();
    if (!value || sending) return;

    if (editingTask) {
      if (value === editingTask.text) {
        cancelEdit();
        return;
      }
      setSending(true);
      setFileError(null);
      try {
        await onUpdateText(editingTask, value);
        cancelEdit();
        composerRef.current?.focus();
      } catch {
        // keep edited text in composer on error
      } finally {
        setSending(false);
      }
      return;
    }

    setSending(true);
    setFileError(null);
    try {
      await onAdd(value);
      setDraft("");
      setAttachedFileName(null);
      setPreviewDraft(false);
      setPreviewDismissed(false);
      composerRef.current?.focus();
    } catch {
      // keep draft so user doesn't lose text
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

  function insertSnippet(snippet: string) {
    setDraft((prev) => (prev ? `${prev}${prev.endsWith("\n") ? "" : "\n"}${snippet}` : snippet));
    setPreviewDraft(false);
    composerRef.current?.focus();
  }

  function handleComposerPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const files = e.clipboardData?.files;
    if (files && files.length > 0 && isMarkdownFile(files[0])) {
      e.preventDefault();
      importMarkdownFile(files[0]);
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

  function startEdit(task: Task) {
    if (editingId === null) {
      savedDraftBeforeEditRef.current = draft;
    }
    setEditingId(task.id);
    setDraft(task.text);
    setPreviewDraft(false);
    setPreviewDismissed(false);
    setRawSourceIds((prev) => {
      if (!prev.has(task.id)) return prev;
      const next = new Set(prev);
      next.delete(task.id);
      return next;
    });
    requestAnimationFrame(() => {
      const el = composerRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(task.text.length, task.text.length);
      }
      document
        .querySelector('[data-editing-bubble="true"]')
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }

  function handleBubbleContextMenu(e: React.MouseEvent, task: Task) {
    if (editingId === task.id) return;
    // Allow native right-click on links so users can open/copy link URLs
    if ((e.target as HTMLElement).closest("a")) return;
    e.preventDefault();
    setContextMenu({ task, x: e.clientX, y: e.clientY });
  }

  function handleBubblePointerDown(e: React.PointerEvent, task: Task) {
    if (editingId === task.id || e.pointerType === "mouse") return;
    if ((e.target as HTMLElement).closest("a, input, label, button")) return;
    cancelLongPress();
    const x = e.clientX;
    const y = e.clientY;
    longPressOriginRef.current = { x, y };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      setContextMenu({ task, x, y });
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
    const { task } = contextMenu;
    const isMd = hasMarkdownSyntax(task.text);
    const showRaw = rawSourceIds.has(task.id);
    const items: ContextMenuItem[] = [
      {
        id: "edit",
        label: "Редактировать",
        icon: <IconEdit size={15} />,
        onSelect: () => startEdit(task),
      },
      {
        id: "toggle",
        label: task.done ? "Снять отметку выполнения" : "Отметить выполненным",
        icon: <IconCheck size={15} />,
        onSelect: () => onToggle(task),
      },
      {
        id: "copy",
        label: "Копировать текст",
        icon: <IconCopy size={15} />,
        onSelect: () => {
          navigator.clipboard?.writeText(task.text).catch(() => {});
        },
      },
    ];
    if (isMd) {
      items.push({
        id: "md-raw",
        label: showRaw ? "Показать превью Markdown" : "Показать исходник .md",
        icon: <IconCode size={15} />,
        onSelect: () => toggleRawSource(task.id),
      });
    }
    items.push({
      id: "delete",
      label: "Удалить",
      icon: <IconTrash size={15} />,
      danger: true,
      onSelect: () => onDelete(task),
    });
    return items;
  }, [contextMenu, rawSourceIds, onToggle, onDelete]);

  const dayLabel = formatFullDay(date);
  const pillDate = isToday ? `Сегодня, ${DAY_PILL_FMT.format(date)}` : DAY_PILL_FMT.format(date);

  return (
    <div className="chat-backdrop" onClick={onClose}>
      <div
        className={`chat-sheet ${dragOver ? "is-drag-over" : ""}`}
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
          if (file) importMarkdownFile(file);
        }}
      >
        <header className="chat-header">
          <div className="chat-header-main">
            <div className="chat-avatar" aria-hidden="true">
              <IconBookmark size={18} />
            </div>
            <div className="chat-header-info">
              <h2 id={titleId} className="chat-title">
                {dayLabel}
              </h2>
              <p className="chat-subtitle">
                {tasks.length === 0
                  ? "Избранное дня · ПКМ или зажатие — меню действий"
                  : `${tasks.length} ${tasks.length === 1 ? "запись" : tasks.length < 5 ? "записи" : "записей"} · выполнено ${doneCount} из ${tasks.length}`}
              </p>
            </div>
          </div>

          <div className="chat-header-actions">
            <div className="chat-day-nav" role="group" aria-label="Переключить день">
              <button
                type="button"
                className="icon-btn icon-btn--sm icon-btn--ghost"
                onClick={onPrevDay}
                disabled={!canPrev}
                aria-label="Предыдущий день"
                title="Предыдущий день"
              >
                <IconChevronLeft size={16} />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--sm icon-btn--ghost"
                onClick={onNextDay}
                disabled={!canNext}
                aria-label="Следующий день"
                title="Следующий день"
              >
                <IconChevronRight size={16} />
              </button>
            </div>

            <button
              type="button"
              className={`icon-btn icon-btn--sm icon-btn--ghost ${searchOpen ? "is-active-icon" : ""}`}
              onClick={() => {
                setSearchOpen((prev) => {
                  if (prev) setSearchQuery("");
                  return !prev;
                });
              }}
              aria-label="Поиск по дню"
              aria-pressed={searchOpen}
              title="Поиск по дню"
            >
              <IconSearch size={16} />
            </button>

            <button
              type="button"
              className="icon-btn icon-btn--sm icon-btn--ghost"
              onClick={onClose}
              aria-label="Закрыть чат дня"
              title="Закрыть (Esc)"
            >
              <IconX size={17} />
            </button>
          </div>
        </header>

        {searchOpen ? (
          <div className="chat-search-bar">
            <IconSearch size={15} className="chat-search-icon" />
            <label htmlFor={searchId} className="sr-only">
              Поиск по записям дня
            </label>
            <input
              ref={searchRef}
              id={searchId}
              name="chat_search"
              type="search"
              autoComplete="off"
              className="chat-search-input"
              placeholder="Найти заметку, код или ссылку…"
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
          <div className="chat-date-divider">
            <span className="chat-date-pill">{pillDate}</span>
          </div>

          {filteredTasks.length === 0 ? (
            <div className="chat-empty">
              <div className="chat-empty-icon" aria-hidden="true">
                <IconBookmark size={26} />
              </div>
              <p className="chat-empty-title">
                {searchQuery.trim()
                  ? "Ничего не найдено"
                  : "Здесь можно хранить заметки, ссылки и .md конспекты"}
              </p>
              <p className="chat-empty-hint">
                {searchQuery.trim()
                  ? "Попробуйте другой запрос"
                  : "Вставьте Markdown-текст или перетащите файл .md. Правый клик (или долгое нажатие) по сообщению открывает редактирование и удаление."}
              </p>
            </div>
          ) : (
            <ul className="chat-messages">
              {filteredTasks.map((task) => {
                const isEditing = editingId === task.id;
                const displayText = isEditing ? draft : task.text;
                const isMd = hasMarkdownSyntax(displayText);
                const showRaw = !isEditing && rawSourceIds.has(task.id);
                const isMenuTarget = contextMenu?.task.id === task.id;
                const urls = extractUrls(displayText);
                const timestamp = formatMessageTime(task.created_at);

                return (
                  <li
                    key={task.id}
                    tabIndex={0}
                    data-editing-bubble={isEditing ? "true" : undefined}
                    className={`chat-bubble ${task.done ? "is-done" : ""} ${isMd ? "is-markdown" : ""} ${isMenuTarget ? "is-menu-target" : ""} ${isEditing ? "is-editing-target" : ""}`}
                    onContextMenu={(e) => handleBubbleContextMenu(e, task)}
                    onPointerDown={(e) => handleBubblePointerDown(e, task)}
                    onPointerMove={handleBubblePointerMove}
                    onPointerUp={cancelLongPress}
                    onPointerCancel={cancelLongPress}
                    onKeyDown={(e) => {
                      if (!isEditing && (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10"))) {
                        e.preventDefault();
                        const rect = e.currentTarget.getBoundingClientRect();
                        setContextMenu({ task, x: rect.left + 24, y: rect.top + 24 });
                      }
                    }}
                  >
                    <div className="chat-bubble-body">
                      <label className="chat-bubble-check">
                        <input
                          type="checkbox"
                          checked={task.done}
                          onChange={() => onToggle(task)}
                          aria-label={
                            task.done ? "Снять отметку выполнения" : "Отметить выполненным"
                          }
                        />
                        <span className="task-checkbox-ui" aria-hidden="true">
                          {task.done ? <IconCheck size={12} strokeWidth={2.5} /> : null}
                        </span>
                      </label>

                      <div className="chat-bubble-content">
                        {showRaw ? (
                          <pre className="md-raw-source">
                            <code>{displayText}</code>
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
                            {isEditing && !displayText.trim() ? (
                              <span className="chat-edit-empty">Пустое сообщение…</span>
                            ) : (
                              <MarkdownContent text={displayText} />
                            )}
                          </div>
                        )}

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
                    </div>

                    <div className="chat-bubble-meta-row">
                      {isEditing ? (
                        <span className="chat-editing-tag">Редактируется</span>
                      ) : null}
                      {isMd ? <span className="task-md-badge">MD</span> : null}
                      {task.done ? (
                        <span className="chat-done-tag">
                          <IconCheck size={11} strokeWidth={2.6} />
                          <span>Готово</span>
                        </span>
                      ) : null}
                      {timestamp ? (
                        <time className="chat-time" dateTime={task.created_at}>
                          {timestamp}
                        </time>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div ref={feedEndRef} />
        </div>

        {dragOver ? (
          <div className="chat-drop-overlay" aria-hidden="true">
            <div className="chat-drop-box">
              <IconCode size={28} />
              <span>Отпустите .md файл, чтобы вставить в день</span>
            </div>
          </div>
        ) : null}

        <footer className="chat-composer-wrap">
          {fileError ? (
            <div className="form-error chat-file-error" role="alert" aria-live="polite">
              {fileError}
            </div>
          ) : null}

          {attachedFileName ? (
            <div className="chat-attached-chip">
              <IconCode size={13} />
              <span>Загружен файл {attachedFileName}</span>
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

          {editingTask ? (
            <div className="chat-editing-banner" role="status">
              <div className="chat-editing-banner-ico" aria-hidden="true">
                <IconEdit size={15} />
              </div>
              <div className="chat-editing-banner-body">
                <span className="chat-editing-banner-title">Редактирование сообщения</span>
                <span className="chat-editing-banner-preview">
                  {stripMarkdownForPreview(editingTask.text) || editingTask.text}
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
              ref={fileInputRef}
              type="file"
              accept=".md,.markdown,.txt,text/markdown,text/plain"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) importMarkdownFile(file);
                e.target.value = "";
              }}
            />
            <div className="chat-composer-tools">
              <button
                type="button"
                className="chat-attach-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={sending}
                aria-label="Прикрепить файл .md"
                title="Открыть файл .md"
              >
                <IconPaperclip size={17} />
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
              Написать заметку, Markdown или задачу
            </label>
            <textarea
              ref={composerRef}
              id={composerId}
              name="chat_message"
              rows={1}
              autoComplete="off"
              className={`chat-composer-input ${mdMode ? "is-mono" : ""}`}
              placeholder={
                mdMode
                  ? "Режим Markdown: вставьте .md текст…"
                  : "Заметка, ссылка или задача…"
              }
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleComposerKeyDown}
              onPaste={handleComposerPaste}
              disabled={sending}
            />
            <button
              type="button"
              className="chat-send-btn"
              onClick={handleSend}
              disabled={!draft.trim() || sending}
              aria-label={editingTask ? "Сохранить изменения" : "Отправить запись"}
              title={
                editingTask
                  ? mdMode
                    ? "Сохранить (Ctrl+Enter)"
                    : "Сохранить (Enter)"
                  : mdMode
                    ? "Отправить (Ctrl+Enter)"
                    : "Отправить (Enter)"
              }
            >
              {editingTask ? <IconCheck size={17} strokeWidth={2.4} /> : <IconSend size={16} />}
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
    </div>
  );
}
