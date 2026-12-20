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

type WrapFormat = "spoiler" | "bold" | "italic" | "underline" | "strike" | "mono";

interface SelectionRange {
  start: number;
  end: number;
}

/**
 * Canonical nesting order (outermost -> innermost).
 * Keeping `mono` innermost ensures outer styles (spoiler, bold, italic, underline, strike)
 * always parse cleanly around inline/block code instead of being swallowed by backticks.
 * Using `_` for italic avoids any ambiguity with `**` for bold.
 */
const CANONICAL_ORDER: WrapFormat[] = [
  "spoiler",
  "bold",
  "italic",
  "underline",
  "strike",
  "mono",
];

const MARKER_PAIRS: Array<{ format: WrapFormat; open: string; close: string; multiline?: boolean }> = [
  { format: "mono", open: "```\n", close: "\n```", multiline: true },
  { format: "spoiler", open: "||", close: "||" },
  { format: "bold", open: "**", close: "**" },
  { format: "underline", open: "++", close: "++" },
  { format: "strike", open: "~~", close: "~~" },
  { format: "mono", open: "`", close: "`" },
  { format: "italic", open: "_", close: "_" },
  { format: "italic", open: "*", close: "*" },
];

interface ExtractedStack {
  outerStart: number;
  outerEnd: number;
  innerText: string;
  formats: Set<WrapFormat>;
  multilineMono: boolean;
}

/**
 * Peels all balanced formatting markers immediately surrounding OR inside [start, end],
 * so stacked formats can be detected and toggled cleanly in any order.
 */
function extractWrapperStack(text: string, start: number, end: number): ExtractedStack {
  let outerStart = start;
  let outerEnd = end;
  let innerStart = start;
  let innerEnd = end;
  const formats = new Set<WrapFormat>();
  let multilineMono = false;

  // 1. Peel symmetric markers sitting immediately OUTSIDE [outerStart, outerEnd]
  let progress = true;
  while (progress) {
    progress = false;
    for (const pair of MARKER_PAIRS) {
      const oLen = pair.open.length;
      const cLen = pair.close.length;
      if (
        outerStart >= oLen &&
        text.slice(outerStart - oLen, outerStart) === pair.open &&
        text.slice(outerEnd, outerEnd + cLen) === pair.close
      ) {
        // Avoid misreading `**` as single `*`
        if (
          pair.open === "*" &&
          outerStart >= 2 &&
          text.slice(outerStart - 2, outerStart) === "**" &&
          text.slice(outerEnd, outerEnd + 2) === "**"
        ) {
          continue;
        }
        outerStart -= oLen;
        outerEnd += cLen;
        formats.add(pair.format);
        if (pair.multiline) multilineMono = true;
        progress = true;
        break;
      }
    }
  }

  // 2. Peel symmetric markers sitting immediately INSIDE [innerStart, innerEnd]
  progress = true;
  while (progress) {
    progress = false;
    const slice = text.slice(innerStart, innerEnd);
    for (const pair of MARKER_PAIRS) {
      const oLen = pair.open.length;
      const cLen = pair.close.length;
      if (
        slice.length > oLen + cLen &&
        slice.startsWith(pair.open) &&
        slice.endsWith(pair.close)
      ) {
        if (pair.open === "*" && slice.startsWith("**") && slice.endsWith("**")) {
          continue;
        }
        innerStart += oLen;
        innerEnd -= cLen;
        formats.add(pair.format);
        if (pair.multiline) multilineMono = true;
        progress = true;
        break;
      }
    }
  }

  return {
    outerStart,
    outerEnd,
    innerText: text.slice(innerStart, innerEnd),
    formats,
    multilineMono,
  };
}

function getDelimiters(
  format: WrapFormat,
  innerText: string,
  preferMultilineMono: boolean
): { open: string; close: string } {
  switch (format) {
    case "spoiler":
      return { open: "||", close: "||" };
    case "bold":
      return { open: "**", close: "**" };
    case "italic":
      return { open: "_", close: "_" };
    case "underline":
      return { open: "++", close: "++" };
    case "strike":
      return { open: "~~", close: "~~" };
    case "mono":
      return preferMultilineMono || innerText.includes("\n")
        ? { open: "```\n", close: "\n```" }
        : { open: "`", close: "`" };
  }
}

function rebuildFromStack(
  text: string,
  stack: ExtractedStack,
  nextFormats: Set<WrapFormat>
): { value: string; start: number; end: number } {
  let prefix = "";
  let suffix = "";

  for (const fmt of CANONICAL_ORDER) {
    if (!nextFormats.has(fmt)) continue;
    const { open, close } = getDelimiters(fmt, stack.innerText, stack.multilineMono);
    prefix += open;
    suffix = close + suffix;
  }

  const rebuilt = prefix + stack.innerText + suffix;
  const value = text.slice(0, stack.outerStart) + rebuilt + text.slice(stack.outerEnd);
  const innerStart = stack.outerStart + prefix.length;
  const innerEnd = innerStart + stack.innerText.length;

  return { value, start: innerStart, end: innerEnd };
}

function toggleQuote(
  text: string,
  start: number,
  end: number
): { value: string; start: number; end: number } {
  // Expand to include any immediately enclosing markers so quoting doesn't split markers
  const stack = extractWrapperStack(text, start, end);
  const fullSegment = text.slice(stack.outerStart, stack.outerEnd);
  const lines = fullSegment.split("\n");
  const allQuoted = lines.every((l) => /^\s*>\s?/.test(l));
  const transformed = allQuoted
    ? lines.map((l) => l.replace(/^\s*>\s?/, "")).join("\n")
    : lines.map((l) => `> ${l}`).join("\n");
  return {
    value: text.slice(0, stack.outerStart) + transformed + text.slice(stack.outerEnd),
    start: stack.outerStart,
    end: stack.outerStart + transformed.length,
  };
}

function clearFormatting(
  text: string,
  start: number,
  end: number
): { value: string; start: number; end: number } {
  const stack = extractWrapperStack(text, start, end);
  const cleaned = stack.innerText
    .replace(/```[\w+-]*\n?([\s\S]*?)```/g, "$1")
    .replace(/^>\s?/gm, "")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, "$1")
    .replace(/(\*\*|__|\+\+|~~|\|\||`)/g, "")
    .replace(/(?<![A-Za-z0-9_])_([^_\n]+)_(?![A-Za-z0-9_])/g, "$1")
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "$1");
  return {
    value: text.slice(0, stack.outerStart) + cleaned + text.slice(stack.outerEnd),
    start: stack.outerStart,
    end: stack.outerStart + cleaned.length,
  };
}

export function applyTextFormat(
  text: string,
  start: number,
  end: number,
  action: FormatAction
): { value: string; start: number; end: number } {
  if (action === "quote") return toggleQuote(text, start, end);
  if (action === "clear") return clearFormatting(text, start, end);

  const stack = extractWrapperStack(text, start, end);
  const nextFormats = new Set(stack.formats);
  if (nextFormats.has(action)) {
    nextFormats.delete(action);
  } else {
    nextFormats.add(action);
  }
  return rebuildFromStack(text, stack, nextFormats);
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
  onFormatApplied?: () => void;
  openLinkSignal?: number;
}

export default function SelectionFormatBar({
  textareaRef,
  value,
  onChange,
  onFormatApplied,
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
  const stack = extractWrapperStack(value, start, end);
  const fullSegment = value.slice(stack.outerStart, stack.outerEnd);

  const isQuote =
    fullSegment.length > 0 && fullSegment.split("\n").every((l) => /^\s*>\s?/.test(l));
  const isSpoiler = stack.formats.has("spoiler");
  const isBold = stack.formats.has("bold");
  const isItalic = stack.formats.has("italic");
  const isUnderline = stack.formats.has("underline");
  const isStrike = stack.formats.has("strike");
  const isMono = stack.formats.has("mono");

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
    onFormatApplied?.();
    restoreRange(res.start, res.end);
  }

  function commitLink() {
    if (!linkUrl.trim()) {
      setLinkMode(false);
      return;
    }
    const res = applyLinkFormat(value, start, end, linkUrl);
    onChange(res.value);
    onFormatApplied?.();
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
