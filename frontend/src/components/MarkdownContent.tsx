import { Fragment, useState, type ReactNode } from "react";
import { IconCheck, IconCopy } from "./Icons";

const MD_DETECT_RE =
  /(^|\n)\s*(#{1,6}\s|```|>\s|[-*+]\s\[[ xX]\]|\|.+\|\s*\n\s*\|[-:\s|]+\|)|\*\*[^*\n]+\*\*|\+\+[^+\n]+\+\+|\|\|[^|\n]+\|\||~~[^~\n]+~~|(?<![A-Za-z0-9_])_[^_\n]+_(?![A-Za-z0-9_])|(?<!\*)\*[^*\n]+\*(?!\*)|`[^`\n]+`|\[[^\]]+\]\(https?:\/\/[^)]+\)/;

export function hasMarkdownSyntax(text: string): boolean {
  return MD_DETECT_RE.test(text);
}

/** Strips Markdown syntax into clean plain text for compact 2-line grid previews. */
export function stripMarkdownForPreview(text: string): string {
  return text
    .replace(/```[\w-]*\n?([\s\S]*?)```/g, " [код] ")
    .replace(/\|\|[^|\n]+\|\|/g, "•••")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, "• ")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1")
    .replace(/(\*\*|__|\+\+|~~)/g, "")
    .replace(/(?<![A-Za-z0-9_])_([^_\n]+)_(?![A-Za-z0-9_])/g, "$1")
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------- Lightweight VS Code–style Syntax Highlighter ----------

const CODE_TOKEN_RE =
  /(\/\/[^\n]*|#[^\n]*|--[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:const|let|var|function|return|if|else|for|while|switch|case|break|continue|import|export|from|default|class|extends|new|try|catch|finally|throw|async|await|type|interface|def|elif|in|not|and|or|None|True|False|true|false|null|undefined|SELECT|FROM|WHERE|JOIN|LEFT|RIGHT|INNER|ON|GROUP|BY|ORDER|LIMIT|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|INDEX|EXPLAIN|ANALYZE|AS|DESC|ASC)\b|\b\d+(?:\.\d+)?\b)/g;

const KEYWORDS = new Set([
  "const", "let", "var", "function", "return", "if", "else", "for", "while", "switch",
  "case", "break", "continue", "import", "export", "from", "default", "class", "extends",
  "new", "try", "catch", "finally", "throw", "async", "await", "type", "interface",
  "def", "elif", "in", "not", "and", "or", "None", "True", "False", "true", "false",
  "null", "undefined", "SELECT", "FROM", "WHERE", "JOIN", "LEFT", "RIGHT", "INNER",
  "ON", "GROUP", "BY", "ORDER", "LIMIT", "INSERT", "INTO", "VALUES", "UPDATE", "SET",
  "DELETE", "CREATE", "TABLE", "INDEX", "EXPLAIN", "ANALYZE", "AS", "DESC", "ASC",
]);

function highlightCode(code: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;

  for (const match of code.matchAll(CODE_TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      nodes.push(code.slice(lastIndex, idx));
    }
    const token = match[0];
    let cls = "tok-plain";
    if (
      token.startsWith("//") ||
      token.startsWith("#") ||
      token.startsWith("--") ||
      token.startsWith("/*")
    ) {
      cls = "tok-comment";
    } else if (token.startsWith('"') || token.startsWith("'") || token.startsWith("`")) {
      cls = "tok-string";
    } else if (/^\d/.test(token)) {
      cls = "tok-number";
    } else if (KEYWORDS.has(token)) {
      cls = "tok-keyword";
    }
    nodes.push(
      <span key={key++} className={cls}>
        {token}
      </span>
    );
    lastIndex = idx + token.length;
  }

  if (lastIndex < code.length) {
    nodes.push(code.slice(lastIndex));
  }
  return nodes;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="md-codeblock">
      <div className="md-codeblock-head">
        <span className="md-codeblock-lang">{language || "code"}</span>
        <button
          type="button"
          className="md-codeblock-copy"
          onClick={handleCopy}
          aria-label="Скопировать код"
        >
          {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
          <span>{copied ? "Скопировано" : "Копировать"}</span>
        </button>
      </div>
      <pre className="md-codeblock-pre">
        <code>{highlightCode(code)}</code>
      </pre>
    </div>
  );
}

function Spoiler({ children }: { children: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      role="button"
      tabIndex={0}
      className={`md-spoiler ${revealed ? "is-revealed" : ""}`}
      aria-label={revealed ? "Скрыть спойлер" : "Показать спойлер"}
      aria-pressed={revealed}
      onClick={(e) => {
        e.stopPropagation();
        setRevealed((v) => !v);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          setRevealed((v) => !v);
        }
      }}
    >
      <span className="md-spoiler-inner">{children}</span>
    </span>
  );
}

// ---------- Inline Markdown Parser ----------
// Ordered outer-to-inner with non-colliding delimiters so arbitrarily stacked styles
// (e.g. ||**_++~~`текст`~~++_**||) parse cleanly without conflicts.

const INLINE_RE =
  /(\|\|[^|\n]+\|\||\*\*[^*\n]+\*\*|(?<![A-Za-z0-9_])_[^_\n]+_(?![A-Za-z0-9_])|\+\+[^+\n]+\+\+|~~[^~\n]+~~|(?<!\*)\*[^*\n]+\*(?!\*)|`[^`\n]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s<>()]+[^\s<>().,!?;:'")\]])/g;

function formatTypography(text: string): string {
  return text
    .replace(/<--?>/g, "↔")
    .replace(/(?<!<)--?>/g, "→")
    .replace(/<--?(?!>)/g, "←");
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;

  // matchAll creates a fresh RegExp iterator per call, safe under recursion.
  for (const match of text.matchAll(INLINE_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      nodes.push(formatTypography(text.slice(lastIndex, idx)));
    }
    const token = match[0];

    if (token.startsWith("||") && token.endsWith("||")) {
      nodes.push(<Spoiler key={key++}>{renderInline(token.slice(2, -2))}</Spoiler>);
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(<strong key={key++}>{renderInline(token.slice(2, -2))}</strong>);
    } else if (token.startsWith("++") && token.endsWith("++")) {
      nodes.push(
        <u key={key++} className="md-underline">
          {renderInline(token.slice(2, -2))}
        </u>
      );
    } else if (token.startsWith("~~") && token.endsWith("~~")) {
      nodes.push(<del key={key++}>{renderInline(token.slice(2, -2))}</del>);
    } else if (
      (token.startsWith("_") && token.endsWith("_")) ||
      (token.startsWith("*") && token.endsWith("*"))
    ) {
      nodes.push(<em key={key++}>{renderInline(token.slice(1, -1))}</em>);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code key={key++} className="md-inline-code">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (linkMatch) {
        nodes.push(
          <a
            key={key++}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="chat-link"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    } else if (/^https?:\/\//.test(token)) {
      nodes.push(
        <a
          key={key++}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          className="chat-link"
        >
          {token}
        </a>
      );
    } else {
      nodes.push(token);
    }

    lastIndex = idx + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(formatTypography(text.slice(lastIndex)));
  }
  return nodes;
}

// ---------- Block Markdown Parser ----------

function splitTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((c) => c.trim());
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(line);
}

interface Props {
  text: string;
}

export default function MarkdownContent({ text }: Props) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (line.trim() === "") {
      i += 1;
      continue;
    }

    // Fenced code block ```lang
    const fenceMatch = line.match(/^\s*```([^\s`]*).*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1];
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing ```
      blocks.push(<CodeBlock key={key++} language={lang} code={codeLines.join("\n")} />);
      continue;
    }

    // Horizontal rule --- or ***
    if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      blocks.push(<hr key={key++} className="md-hr" />);
      i += 1;
      continue;
    }

    // Headings # .. ####
    const headingMatch = line.match(/^\s*(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = Math.min(headingMatch[1].length, 4);
      const content = renderInline(headingMatch[2].trim());
      if (level === 1) blocks.push(<h1 key={key++} className="md-h1">{content}</h1>);
      else if (level === 2) blocks.push(<h2 key={key++} className="md-h2">{content}</h2>);
      else if (level === 3) blocks.push(<h3 key={key++} className="md-h3">{content}</h3>);
      else blocks.push(<h4 key={key++} className="md-h4">{content}</h4>);
      i += 1;
      continue;
    }

    // GFM Table
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableCells(line);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        rows.push(splitTableCells(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={key++} className="md-table-wrap">
          <table className="md-table">
            <thead>
              <tr>
                {headers.map((h, ci) => (
                  <th key={ci}>{renderInline(h)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td key={ci}>{renderInline(row[ci] ?? "")}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote > ...
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote key={key++} className="md-blockquote">
          <MarkdownContent text={quoteLines.join("\n")} />
        </blockquote>
      );
      continue;
    }

    // Unordered list (-, *, +, •) including task list items (- [ ] / - [x])
    if (/^\s*[-*+•]\s+/.test(line)) {
      const items: { text: string; checked: boolean | null }[] = [];
      while (i < lines.length && /^\s*[-*+•]\s+/.test(lines[i])) {
        const raw = lines[i].replace(/^\s*[-*+•]\s+/, "");
        const checkMatch = raw.match(/^\[([ xX])\]\s+(.*)$/);
        if (checkMatch) {
          items.push({ text: checkMatch[2], checked: checkMatch[1].toLowerCase() === "x" });
        } else {
          items.push({ text: raw, checked: null });
        }
        i += 1;
      }
      const isTaskList = items.some((it) => it.checked !== null);
      blocks.push(
        <ul key={key++} className={`md-list ${isTaskList ? "md-list--tasks" : ""}`}>
          {items.map((item, idx) => (
            <li key={idx} className={item.checked ? "is-checked" : undefined}>
              {item.checked !== null ? (
                <span className={`md-task-box ${item.checked ? "is-checked" : ""}`} aria-hidden="true">
                  {item.checked ? <IconCheck size={10} strokeWidth={2.75} /> : null}
                </span>
              ) : null}
              <span>{renderInline(item.text)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list (1. 2. ...)
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={key++} className="md-list md-list--ordered">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (consecutive non-block lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^\s*(```|#{1,6}\s|>\s?|[-*+•]\s+|\d+\.\s+|(?:---+|\*\*\*+|___+)\s*$)/.test(lines[i]) &&
      !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    if (paraLines.length === 0) {
      // Guarantee forward progress on any unrecognized edge-case line
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p key={key++} className="md-p">
        {paraLines.map((pl, idx) => (
          <Fragment key={idx}>
            {idx > 0 ? <br /> : null}
            {renderInline(pl)}
          </Fragment>
        ))}
      </p>
    );
  }

  return <div className="md-body">{blocks}</div>;
}
