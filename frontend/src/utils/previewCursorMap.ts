import type { MouseEvent as ReactMouseEvent } from "react";

interface CharPos {
  ch: string;
  rawIdx: number;
}

/**
 * Strips Markdown syntax from `raw` while recording the exact source index
 * (`rawIdx`) for every surviving visible character.
 */
function buildRawVisibleMap(raw: string): CharPos[] {
  const result: CharPos[] = [];
  const len = raw.length;
  let i = 0;
  let inCodeFence = false;
  let atLineStart = true;

  while (i < len) {
    // Handle line start block prefixes
    if (atLineStart) {
      // Fenced code block delimiter ```lang
      const fenceMatch = raw.slice(i).match(/^[ \t]*```[^\n]*(\n|$)/);
      if (fenceMatch) {
        inCodeFence = !inCodeFence;
        i += fenceMatch[0].length;
        atLineStart = true;
        continue;
      }

      if (!inCodeFence) {
        // Horizontal rule
        const hrMatch = raw.slice(i).match(/^[ \t]*(?:---+|___+|\*\*\*+)[ \t]*(?:\n|$)/);
        if (hrMatch) {
          i += hrMatch[0].length;
          atLineStart = true;
          continue;
        }
        // Heading: # .. ######
        const headingMatch = raw.slice(i).match(/^[ \t]*#{1,6}[ \t]+/);
        if (headingMatch) {
          i += headingMatch[0].length;
          atLineStart = false;
          continue;
        }
        // Blockquote: >
        const quoteMatch = raw.slice(i).match(/^[ \t]*>[ \t]?/);
        if (quoteMatch) {
          i += quoteMatch[0].length;
          atLineStart = false;
          continue;
        }
        // Task list item: - [ ] or - [x]
        const taskMatch = raw.slice(i).match(/^[ \t]*[-*+][ \t]+\[[ xX]\][ \t]+/);
        if (taskMatch) {
          i += taskMatch[0].length;
          atLineStart = false;
          continue;
        }
        // Unordered list: - / * / +
        const ulMatch = raw.slice(i).match(/^[ \t]*[-*+][ \t]+/);
        if (ulMatch) {
          i += ulMatch[0].length;
          atLineStart = false;
          continue;
        }
        // Ordered list: 1.
        const olMatch = raw.slice(i).match(/^[ \t]*\d+\.[ \t]+/);
        if (olMatch) {
          i += olMatch[0].length;
          atLineStart = false;
          continue;
        }
      }
      atLineStart = false;
    }

    const ch = raw[i];
    if (ch === "\n") {
      result.push({ ch: "\n", rawIdx: i });
      i += 1;
      atLineStart = true;
      continue;
    }

    if (inCodeFence) {
      result.push({ ch, rawIdx: i });
      i += 1;
      continue;
    }

    // Inline code: `...`
    if (ch === "`") {
      const endTick = raw.indexOf("`", i + 1);
      if (endTick !== -1 && !raw.slice(i + 1, endTick).includes("\n")) {
        for (let k = i + 1; k < endTick; k++) {
          result.push({ ch: raw[k], rawIdx: k });
        }
        i = endTick + 1;
        continue;
      }
    }

    // Markdown link: [label](https://...)
    if (ch === "[") {
      const linkMatch = raw.slice(i).match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)/);
      if (linkMatch) {
        const label = linkMatch[1];
        const inner = buildRawVisibleMap(label);
        for (const item of inner) {
          result.push({ ch: item.ch, rawIdx: i + 1 + item.rawIdx });
        }
        i += linkMatch[0].length;
        continue;
      }
    }

    // Typographic arrows rendered by MarkdownContent outside code blocks
    const arrowRest = raw.slice(i);
    const biArrow = arrowRest.match(/^<--?>/);
    if (biArrow) {
      result.push({ ch: "↔", rawIdx: i });
      i += biArrow[0].length;
      continue;
    }
    const rightArrow = arrowRest.match(/^--?>/);
    if (rightArrow) {
      result.push({ ch: "→", rawIdx: i });
      i += rightArrow[0].length;
      continue;
    }
    const leftArrow = arrowRest.match(/^<--?/);
    if (leftArrow) {
      result.push({ ch: "←", rawIdx: i });
      i += leftArrow[0].length;
      continue;
    }

    // Two-char inline formatting delimiters: **, __, ~~, ++, ||
    const two = raw.slice(i, i + 2);
    if (two === "**" || two === "__" || two === "~~" || two === "++" || two === "||") {
      i += 2;
      continue;
    }

    // Single-char italic delimiters: _ or * (when not inside an identifier for _)
    if (ch === "*") {
      i += 1;
      continue;
    }
    if (ch === "_") {
      const prev = i > 0 ? raw[i - 1] : "";
      const next = i + 1 < len ? raw[i + 1] : "";
      const insideWord = /[A-Za-z0-9]/.test(prev) && /[A-Za-z0-9]/.test(next);
      if (!insideWord) {
        i += 1;
        continue;
      }
    }

    result.push({ ch, rawIdx: i });
    i += 1;
  }

  return result;
}

/**
 * Maps a character offset in the rendered preview DOM text back to the
 * corresponding character offset in the raw Markdown textarea value.
 */
export function mapVisibleOffsetToRawOffset(
  rawText: string,
  visibleText: string,
  visibleOffset: number
): number {
  if (!rawText) return 0;
  if (visibleOffset >= visibleText.length) return rawText.length;

  const entries = buildRawVisibleMap(rawText);
  if (entries.length === 0) return rawText.length;
  if (visibleOffset <= 0) return entries[0].rawIdx;

  let ei = 0;
  let lastRawIdx = 0;

  for (let vi = 0; vi < visibleOffset; vi++) {
    const vch = visibleText[vi];
    if (/\s/.test(vch)) {
      // Advance past matching whitespace in entries if present
      while (ei < entries.length && /\s/.test(entries[ei].ch)) {
        lastRawIdx = entries[ei].rawIdx + 1;
        ei += 1;
      }
      continue;
    }

    // Skip whitespace in entries to align next non-whitespace character
    while (ei < entries.length && /\s/.test(entries[ei].ch)) {
      ei += 1;
    }

    // Search forward up to a small window for the matching character
    const maxLookahead = Math.min(entries.length, ei + 24);
    let found = -1;
    for (let k = ei; k < maxLookahead; k++) {
      if (entries[k].ch === vch) {
        found = k;
        break;
      }
    }

    if (found !== -1) {
      lastRawIdx = entries[found].rawIdx + 1;
      ei = found + 1;
    }
  }

  // If the user clicked right before a non-whitespace char, snap to its exact start
  if (visibleOffset < visibleText.length && !/\s/.test(visibleText[visibleOffset])) {
    let probe = ei;
    while (probe < entries.length && /\s/.test(entries[probe].ch)) {
      probe += 1;
    }
    const targetCh = visibleText[visibleOffset];
    const maxLookahead = Math.min(entries.length, probe + 12);
    for (let k = probe; k < maxLookahead; k++) {
      if (entries[k].ch === targetCh) {
        return entries[k].rawIdx;
      }
    }
  }

  return Math.max(0, Math.min(rawText.length, lastRawIdx));
}

function getCaretFromPoint(
  x: number,
  y: number
): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (
      x: number,
      y: number
    ) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };

  if (typeof doc.caretPositionFromPoint === "function") {
    const pos = doc.caretPositionFromPoint(x, y);
    if (pos && pos.offsetNode) {
      return { node: pos.offsetNode, offset: pos.offset };
    }
  }

  if (typeof doc.caretRangeFromPoint === "function") {
    const range = doc.caretRangeFromPoint(x, y);
    if (range && range.startContainer) {
      return { node: range.startContainer, offset: range.startOffset };
    }
  }

  return null;
}

function isIgnoredPreviewNode(node: Node): boolean {
  const el =
    node.nodeType === Node.ELEMENT_NODE
      ? (node as Element)
      : node.parentElement;
  return Boolean(el?.closest(".md-codeblock-head, .md-live-preview-head"));
}

/**
 * Handles clicks on the rendered live preview and moves the textarea caret
 * directly to the clicked character position in the raw Markdown source.
 */
export function jumpToTextareaFromPreviewClick(
  e: ReactMouseEvent<HTMLElement>,
  rawText: string,
  textarea: HTMLTextAreaElement | null
): void {
  if (!textarea) return;

  const target = e.target as HTMLElement | null;
  if (!target) return;

  // Don't hijack clicks on preview header buttons, code copy buttons, links, or unrevealed spoilers
  if (
    target.closest(
      "button, a, .md-codeblock-head, .md-live-preview-head, .md-spoiler:not(.is-revealed)"
    )
  ) {
    return;
  }

  // Don't hijack if user dragged to select text inside preview
  const sel = window.getSelection();
  if (sel && sel.toString().length > 0) {
    return;
  }

  const root = e.currentTarget;
  const caret = getCaretFromPoint(e.clientX, e.clientY);

  let rawOffset = rawText.length;

  if (caret && root.contains(caret.node) && !isIgnoredPreviewNode(caret.node)) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let visibleText = "";
    let visibleOffset = -1;

    // Resolve element caret into a text node if browser returned an element container
    let targetNode: Node = caret.node;
    let targetOffset = caret.offset;
    if (targetNode.nodeType === Node.ELEMENT_NODE) {
      const child = targetNode.childNodes[targetOffset] ?? targetNode.lastChild;
      if (child) {
        targetNode = child;
        targetOffset =
          caret.offset >= caret.node.childNodes.length
            ? (child.textContent?.length ?? 0)
            : 0;
      }
    }

    let current: Node | null;
    while ((current = walker.nextNode())) {
      if (isIgnoredPreviewNode(current)) continue;
      const chunk = current.textContent ?? "";
      if (visibleOffset === -1) {
        if (current === targetNode) {
          visibleOffset = visibleText.length + Math.min(targetOffset, chunk.length);
        } else if (targetNode.contains(current)) {
          visibleOffset = visibleText.length;
        }
      }
      visibleText += chunk;
    }

    if (visibleOffset !== -1) {
      rawOffset = mapVisibleOffsetToRawOffset(rawText, visibleText, visibleOffset);
    }
  }

  textarea.focus();
  textarea.setSelectionRange(rawOffset, rawOffset);

  // Scroll textarea gently so the target line is visible if scrollable
  if (textarea.scrollHeight > textarea.clientHeight) {
    const before = rawText.slice(0, rawOffset);
    const totalLines = Math.max(1, rawText.split("\n").length);
    const targetLine = before.split("\n").length - 1;
    const ratio = targetLine / totalLines;
    textarea.scrollTop = Math.max(
      0,
      ratio * textarea.scrollHeight - textarea.clientHeight * 0.4
    );
  }
}
