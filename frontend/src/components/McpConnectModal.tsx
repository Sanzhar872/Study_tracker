import { useEffect, useId, useState } from "react";
import { api, BASE_URL } from "../api/client";
import type { McpConfig } from "../types";
import { IconCheck, IconCode, IconCopy, IconX } from "./Icons";

interface Props {
  onClose: () => void;
}

export default function McpConnectModal({ onClose }: Props) {
  const [config, setConfig] = useState<McpConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const titleId = useId();

  useEffect(() => {
    let cancelled = false;
    api.auth
      .mcpConfig()
      .then((data) => {
        if (!cancelled) setConfig(data);
      })
      .catch(() => {
        if (!cancelled) setError("Не удалось получить MCP-ссылку. Попробуйте ещё раз.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const fullUrl = config ? `${BASE_URL.replace(/\/$/, "")}${config.mcp_path}` : "";
  const maskedUrl = config
    ? `${BASE_URL.replace(/\/$/, "")}/mcp/${config.token.slice(0, 10)}••••••••••••`
    : "";

  async function handleCopy() {
    if (!fullUrl) return;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setRevealed(true);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal mcp-modal">
        <header className="modal-header">
          <div className="mcp-modal-title-wrap">
            <span className="mcp-modal-ico" aria-hidden="true">
              <IconCode size={17} />
            </span>
            <div>
              <h2 id={titleId} className="modal-title">
                Подключить Claude (MCP)
              </h2>
              <p className="mcp-modal-sub">
                Прямой доступ только на чтение к твоим предметам, темам и конспектам
              </p>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn icon-btn--ghost"
            onClick={onClose}
            aria-label="Закрыть окно"
          >
            <IconX size={18} />
          </button>
        </header>

        <div className="mcp-modal-body">
          {loading ? (
            <div className="mcp-loading">Генерируем персональную MCP-ссылку…</div>
          ) : error ? (
            <div className="form-error" role="alert">
              {error}
            </div>
          ) : (
            <>
              <div className="mcp-url-section">
                <div className="mcp-url-label-row">
                  <span className="mcp-url-label">Персональный Remote MCP URL</span>
                  <button
                    type="button"
                    className="mcp-reveal-btn"
                    onClick={() => setRevealed((v) => !v)}
                  >
                    {revealed ? "Скрыть" : "Показать"}
                  </button>
                </div>

                <div className="mcp-url-box">
                  <code className="mcp-url-code">{revealed ? fullUrl : maskedUrl}</code>
                  <button
                    type="button"
                    className={`btn btn-sm ${copied ? "btn-primary" : ""}`}
                    onClick={handleCopy}
                  >
                    {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                    <span>{copied ? "Скопировано" : "Копировать"}</span>
                  </button>
                </div>

                <p className="mcp-security-note">
                  Ссылка действует {config?.expires_days ?? 365} дн. и даёт доступ только на чтение
                  твоих конспектов. Не отправляй её посторонним.
                </p>
              </div>

              <div className="mcp-steps-card">
                <h3 className="mcp-section-title">Как подключить в браузерном claude.ai</h3>
                <ol className="mcp-steps-list">
                  <li>
                    Открой <strong>claude.ai</strong> → <strong>Settings</strong> (или{" "}
                    <strong>Customize</strong>) → <strong>Connectors</strong> →{" "}
                    <strong>Add custom connector</strong>.
                  </li>
                  <li>
                    Введи название <code>Study Tracker</code> и вставь скопированную ссылку в поле{" "}
                    <strong>Remote MCP server URL</strong>.
                  </li>
                  <li>
                    Нажми <strong>Add</strong> — теперь в любом чате просто напиши Клоду:{" "}
                    <em>
                      «Посмотри мои конспекты по Cyber security и объясни новую тему на моём уровне»
                    </em>
                    .
                  </li>
                </ol>
              </div>

              <div className="mcp-tools-card">
                <h3 className="mcp-section-title">Доступные инструменты для Claude</h3>
                <ul className="mcp-tools-list">
                  <li>
                    <code>list_subjects</code> — предметы, темы, % освоения и число заметок
                  </li>
                  <li>
                    <code>get_subject_knowledge</code> — все конспекты по предмету (можно исключать
                    темы)
                  </li>
                  <li>
                    <code>get_topic_notes</code> — конспекты и скриншоты конкретной темы
                  </li>
                  <li>
                    <code>search_notes</code> — быстрый поиск по ключевым словам
                  </li>
                </ul>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
