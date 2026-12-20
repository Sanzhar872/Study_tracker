import { useEffect, useRef, useState, type RefObject } from "react";
import { IconCheck, IconX } from "./Icons";

export type FormatAction =
  | "quote"
  | "spoiler"
  | "bold"
  | "italic"
  | "underline"
  | "strike"
  | "mono"
  | "clear";

interface SelectionRange {
  start: number;
  end: number;
}

const WRAP_MARKERS: Record<
  Exclude<FormatAction, "quote" | "mono" | "clear">,
  { open: string; close: string }
> = {
  bold: { open: "**", close: "**" },
  italic: { open: "*", close: "*" },
  underline: { open: "++", close: "++" },
  strike: { open: "~~", close: "~~" },
  spoiler: { open: "||", close: "||" },
};

function isWrapped(text: string, start: number, end: number, open: string, close: string): boolean {
  const selected = text.slice(start, end);
  if (
    selected.length >= open.length + close.length &&
    selected.startsWith(open) &&
    selected.endsWith(close)
  ) {
    return true;
  }
  const before = text.slice(Math.max(0, start - open.length), start);
  const after = text.slice(end, end + close.length);
  return before === open && after === close;
}

function toggleWrap(
  text: string,
  start: number,
  end: number,
  open: string,
  close: string
): { value: string; start: number; end: number } {
  const selected = text.slice(start, end);

  // Case 1: markers are inside selection
  if (
    selected.length >= open.length + close.length &&
    selected.startsWith(open) &&
    selected.endsWith(close)
  ) {
    const inner = selected.slice(open.length, selected.length - close.length);
    return {
      value: text.slice(0, start) + inner + text.slice(end),
      start,
      end: start + inner.length,
    };
  }

  // Case 2: markers sit immediately outside selection
  const before = text.slice(Math.max(0, start - open.length), start);
  const after = text.slice(end, end + close.length);
  if (before === open && after === close) {
    const newStart = start - open.length;
    return {
      value: text.slice(0, newStart) + selected + text.slice(end + close.length),
      start: newStart,
      end: newStart + selected.length,
    };
  }

  // Case 3: wrap selection
  const wrapped = open + selected + close;
  return {
    value: text.slice(0, start) + wrapped + text.slice(end),
    start: start + open.length,
    end: start + open.length + selected.length,
  };
}

function toggleQuote(
  text: string,
  start: number,
  end: number
): { value: string; start: number; end: number } {
  const selected = text.slice(start, end);
  const lines = selected.split("\n");
  const allQuoted = lines.every((l) => /^\s*>\s?/.test(l));
  const transformed = allQuoted
    ? lines.map((l) => l.replace(/^\s*>\s?/, "")).join("\n")
    : lines.map((l) => `> ${l}`).join("\n");
  return {
    value: text.slice(0, start) + transformed + text.slice(end),
    start,
    end: start + transformed.length,
  };
}

function toggleMono(
  text: string,
  start: number,
  end: number
): { value: string; start: number; end: number } {
  const selected = text.slice(start, end);
  if (selected.includes("\n") || isWrapped(text, start, end, "```\n", "\n```")) {
    return toggleWrap(text, start, end, "```\n", "\n```");
  }
  return toggleWrap(text, start, end, "`", "`");
}

function clearFormatting(
  text: string,
  start: number,
  end: number
): { value: string; start: number; end: number } {
  let s = start;
  let e = end;

  // Also strip symmetric markers sitting immediately outside the current selection
  const pairs: [string, string][] = [
    ["```\n", "\n```"],
    ["**", "**"],
    ["__", "__"],
    ["++", "++"],
    ["~~", "~~"],
    ["||", "||"],
    ["`", "`"],
    ["*", "*"],
  ];

  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const [open, close] of pairs) {
      if (
        s >= open.length &&
        text.slice(s - open.length, s) === open &&
        text.slice(e, e + close.length) === close
      ) {
        s -= open.length;
        e += close.length;
        expanded = true;
        break;
      }
    }
  }

  const selected = text.slice(s, e);
  const cleaned = selected
    .replace(/```[\w+-]*\n?([\s\S]*?)```/g, "$1")
    .replace(/^>\s?/gm, "")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, "$1")
    .replace(/(\*\*|__|\+\+|~~|\|\||`|\*)/g, "");
  return {
    value: text.slice(0, s) + cleaned + text.slice(e),
    start: s,
    end: s + cleaned.length,
  };
}

export function applyTextFormat(
  text: string,
  start: number,
  end: number,
  action: FormatAction
): { value: string; start: number; end: number } {
  if (action === "quote") return toggleQuote(text, start, end);
  if (action === "mono") return toggleMono(text, start, end);
  if (action === "clear") return clearFormatting(text, start, end);
  const { open, close } = WRAP_MARKERS[action];
  return toggleWrap(text, start, end, open, close);
}

export function applyLinkFormat(
  text: string,
  start: number,
  end: number,
  rawUrl: string
): { value: string; start: number; end: number } {
  let url = rawUrl.trim();
  if (!/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }
  const selected = text.slice(start, end);
  const linked = `[${selected}](${url})`;
  return {
    value: text.slice(0, start) + linked + text.slice(end),
    start,
    end: start + linked.length,
  };
}

/** Handles Ctrl/Cmd formatting shortcuts when text is selected in a textarea. */
export function getShortcutFormatAction(
  e: React.KeyboardEvent<HTMLTextAreaElement>
): FormatAction | "link" | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const key = e.key.toLowerCase();
  if (!e.shiftKey) {
    if (key === "b") return "bold";
    if (key === "i") return "italic";
    if (key === "u") return "underline";
    if (key === "k") return "link";
    return null;
  }
  if (key === "x") return "strike";
  if (key === "m") return "mono";
  if (key === "p") return "spoiler";
  return null;
}

interface Props {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (next: string) => void;
  openLinkSignal?: number;
}

export default function SelectionFormatBar({
  textareaRef,
  value,
  onChange,
  openLinkSignal = 0,
}: Props) {
  const [selection, setSelection] = useState<SelectionRange | null>(null);
  const [linkMode, setLinkMode] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const linkInputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<SelectionRange | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;

    function syncSelection() {
      const target = textareaRef.current;
      if (!target) return;
      const start = target.selectionStart ?? 0;
      const end = target.selectionEnd ?? 0;
      if (end > start && target.value.slice(start, end).trim().length > 0) {
        const range = { start, end };
        savedRangeRef.current = range;
        setSelection(range);
      } else if (!linkMode) {
        setSelection(null);
      }
    }

    el.addEventListener("select", syncSelection);
    el.addEventListener("keyup", syncSelection);
    el.addEventListener("mouseup", syncSelection);
    el.addEventListener("touchend", syncSelection);
    document.addEventListener("selectionchange", syncSelection);

    return () => {
      el.removeEventListener("select", syncSelection);
      el.removeEventListener("keyup", syncSelection);
      el.removeEventListener("mouseup", syncSelection);
      el.removeEventListener("touchend", syncSelection);
      document.removeEventListener("selectionchange", syncSelection);
    };
  }, [textareaRef, linkMode]);

  useEffect(() => {
    if (openLinkSignal > 0 && selection) {
      setLinkMode(true);
      setLinkUrl("");
    }
  }, [openLinkSignal]);

  useEffect(() => {
    if (linkMode) {
      linkInputRef.current?.focus();
    }
  }, [linkMode]);

  // Clear toolbar if text becomes empty
  useEffect(() => {
    if (!value) {
      setSelection(null);
      setLinkMode(false);
    }
  }, [value]);

  if (!selection && !linkMode) return null;

  const activeRange = selection ?? savedRangeRef.current;
  if (!activeRange) return null;

  const { start, end } = activeRange;
  const selectedText = value.slice(start, end);

  const isQuote =
    selectedText.length > 0 && selectedText.split("\n").every((l) => /^\s*>\s?/.test(l));
  const isSpoiler = isWrapped(value, start, end, "||", "||");
  const isBold = isWrapped(value, start, end, "**", "**");
  const isItalic =
    isWrapped(value, start, end, "*", "*") && !isWrapped(value, start, end, "**", "**");
  const isUnderline = isWrapped(value, start, end, "++", "++");
  const isStrike = isWrapped(value, start, end, "~~", "~~");
  const isMono =
    isWrapped(value, start, end, "`", "`") || isWrapped(value, start, end, "```\n", "\n```");

  function restoreRange(nextStart: number, nextEnd: number) {
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(nextStart, nextEnd);
      const next = { start: nextStart, end: nextEnd };
      savedRangeRef.current = next;
      setSelection(nextEnd > nextStart ? next : null);
    });
  }

  function handleAction(action: FormatAction) {
    const res = applyTextFormat(value, start, end, action);
    onChange(res.value);
    restoreRange(res.start, res.end);
  }

  function commitLink() {
    if (!linkUrl.trim()) {
      setLinkMode(false);
      return;
    }
    const res = applyLinkFormat(value, start, end, linkUrl);
    onChange(res.value);
    setLinkMode(false);
    setLinkUrl("");
    restoreRange(res.start, res.end);
  }

  return (
    <div
      className="fmt-pill-wrap"
      role="toolbar"
      aria-label="Форматирование выделенного текста"
      onMouseDown={(e) => {
        // Keep textarea selection intact when clicking toolbar buttons
        if (!linkMode) e.preventDefault();
      }}
    >
      <div className="fmt-pill">
        {linkMode ? (
          <div className="fmt-link-form">
            <input
              ref={linkInputRef}
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              className="fmt-link-input"
              placeholder="https://example.com…"
              aria-label="URL ссылки"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitLink();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setLinkMode(false);
                  restoreRange(start, end);
                }
              }}
            />
            <button
              type="button"
              className="fmt-btn is-active"
              onClick={commitLink}
              disabled={!linkUrl.trim()}
              aria-label="Применить ссылку"
              title="Применить"
            >
              <IconCheck size={15} />
            </button>
            <button
              type="button"
              className="fmt-btn"
              onClick={() => {
                setLinkMode(false);
                restoreRange(start, end);
              }}
              aria-label="Отменить ссылку"
              title="Отмена"
            >
              <IconX size={15} />
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              className={`fmt-btn ${isQuote ? "is-active" : ""}`}
              aria-label="Цитата"
              aria-pressed={isQuote}
              title="Цитата"
              onClick={() => handleAction("quote")}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 6v12" />
                <path d="M9 8h4M9 12h6M9 16h10" />
                <path d="M17 6h2v2l-1 1M21 6h-1v2l-1 1" />
              </svg>
            </button>

            <button
              type="button"
              className={`fmt-btn ${isSpoiler ? "is-active" : ""}`}
              aria-label="Спойлер (скрытый текст)"
              aria-pressed={isSpoiler}
              title="Спойлер (Ctrl+Shift+P)"
              onClick={() => handleAction("spoiler")}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="6" cy="6" r="1.4" />
                <circle cx="10" cy="6" r="1.4" />
                <circle cx="14" cy="6" r="1.4" />
                <circle cx="18" cy="6" r="1.4" />
                <circle cx="6" cy="10" r="1.4" />
                <circle cx="10" cy="10" r="1.4" />
                <circle cx="14" cy="10" r="1.4" />
                <circle cx="18" cy="10" r="1.4" />
                <circle cx="6" cy="14" r="1.4" />
                <circle cx="10" cy="14" r="1.4" />
                <circle cx="14" cy="14" r="1.4" />
                <circle cx="18" cy="14" r="1.4" />
                <circle cx="6" cy="18" r="1.4" />
                <circle cx="10" cy="18" r="1.4" />
                <circle cx="14" cy="18" r="1.4" />
                <circle cx="18" cy="18" r="1.4" />
              </svg>
            </button>

            <span className="fmt-sep" aria-hidden="true" />

            <button
              type="button"
              className={`fmt-btn fmt-letter fmt-letter--bold ${isBold ? "is-active" : ""}`}
              aria-label="Жирный"
              aria-pressed={isBold}
              title="Жирный (Ctrl+B)"
              onClick={() => handleAction("bold")}
            >
              B
            </button>

            <button
              type="button"
              className={`fmt-btn fmt-letter fmt-letter--italic ${isItalic ? "is-active" : ""}`}
              aria-label="Курсив"
              aria-pressed={isItalic}
              title="Курсив (Ctrl+I)"
              onClick={() => handleAction("italic")}
            >
              I
            </button>

            <button
              type="button"
              className={`fmt-btn fmt-letter fmt-letter--underline ${isUnderline ? "is-active" : ""}`}
              aria-label="Подчёркнутый"
              aria-pressed={isUnderline}
              title="Подчёркнутый (Ctrl+U)"
              onClick={() => handleAction("underline")}
            >
              U
            </button>

            <button
              type="button"
              className={`fmt-btn fmt-letter fmt-letter--strike ${isStrike ? "is-active" : ""}`}
              aria-label="Зачёркнутый"
              aria-pressed={isStrike}
              title="Зачёркнутый (Ctrl+Shift+X)"
              onClick={() => handleAction("strike")}
            >
              S
            </button>

            <button
              type="button"
              className={`fmt-btn fmt-letter fmt-letter--mono ${isMono ? "is-active" : ""}`}
              aria-label="Моноширинный код"
              aria-pressed={isMono}
              title="Моноширинный (Ctrl+Shift+M)"
              onClick={() => handleAction("mono")}
            >
              M
            </button>

            <span className="fmt-sep" aria-hidden="true" />

            <button
              type="button"
              className="fmt-btn"
              aria-label="Добавить ссылку"
              title="Ссылка (Ctrl+K)"
              onClick={() => {
                setLinkMode(true);
                setLinkUrl("");
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
              </svg>
            </button>

            <span className="fmt-sep" aria-hidden="true" />

            <button
              type="button"
              className="fmt-btn"
              aria-label="Очистить форматирование"
              title="Очистить форматирование"
              onClick={() => handleAction("clear")}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 6h8M3 10h6M3 14h4" />
                <path d="m14 14 6-6" />
                <path d="M11 17c1.2-1.8 3.2-3 5-3 1.5 0 3 1.2 3 3 0 1.4-.8 2.8-2.2 3.5-.9.4-2.1.5-3.3.2-1.2-.3-2.3-1-2.5-3.7Z" />
              </svg>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
