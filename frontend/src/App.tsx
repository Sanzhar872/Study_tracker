import { useCallback, useEffect, useState } from "react";
import WeekPage from "./pages/WeekPage";
import ManagePage from "./pages/ManagePage";
import PlannerPage from "./pages/PlannerPage";
import AuthPage from "./pages/AuthPage";
import ServerGate from "./components/ServerGate";
import McpConnectModal from "./components/McpConnectModal";
import {
  IconBook,
  IconCalendar,
  IconChecklist,
  IconCode,
  IconLogo,
  IconLogout,
} from "./components/Icons";
import { api, clearToken, getToken, setUnauthorizedHandler } from "./api/client";
import type { User } from "./types";

type Page = "week" | "planner" | "manage";

const VALID_PAGES = new Set<Page>(["week", "planner", "manage"]);

function readInitialPage(): Page {
  const raw = new URLSearchParams(window.location.search).get("tab") as Page | null;
  return raw && VALID_PAGES.has(raw) ? raw : "week";
}

interface NavItem {
  id: Page;
  label: string;
  shortLabel: string;
  Icon: typeof IconCalendar;
}

const NAV_ITEMS: NavItem[] = [
  { id: "week", label: "Дашборд", shortLabel: "Дашборд", Icon: IconCalendar },
  { id: "planner", label: "Планировщик", shortLabel: "План", Icon: IconChecklist },
  { id: "manage", label: "Предметы и темы", shortLabel: "Предметы", Icon: IconBook },
];

function userInitials(email: string): string {
  const local = email.split("@")[0] ?? "";
  return local.slice(0, 2).toUpperCase() || "ST";
}

function AppContent() {
  const [page, setPage] = useState<Page>(readInitialPage);
  const [user, setUser] = useState<User | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);

  const navigate = useCallback((nextPage: Page) => {
    setPage(nextPage);
    const url = new URL(window.location.href);
    if (nextPage === "week") {
      url.searchParams.delete("tab");
    } else {
      url.searchParams.set("tab", nextPage);
    }
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
  }, []);

  useEffect(() => {
    function handlePopState() {
      setPage(readInitialPage());
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (!getToken()) {
      setCheckingSession(false);
      return;
    }
    api.auth
      .me()
      .then(setUser)
      .catch(() => clearToken())
      .finally(() => setCheckingSession(false));
  }, []);

  function handleLogout() {
    clearToken();
    setUser(null);
  }

  if (checkingSession) {
    return (
      <div className="session-loading" role="status" aria-live="polite">
        <div className="session-spinner" aria-hidden="true" />
        <span>Загрузка…</span>
      </div>
    );
  }

  if (!user) {
    return <AuthPage onAuthenticated={setUser} />;
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Перейти к содержимому
      </a>

      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand" translate="no">
            <span className="brand-mark">
              <IconLogo size={26} />
            </span>
            <span className="brand-name">Study Tracker</span>
          </div>

          <nav className="nav-desktop" aria-label="Основная навигация">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = page === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={`nav-pill ${active ? "is-active" : ""}`}
                  aria-current={active ? "page" : undefined}
                  onClick={() => navigate(id)}
                >
                  <Icon size={16} />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="topbar-account">
            <button
              type="button"
              className="mcp-nav-btn"
              onClick={() => setMcpModalOpen(true)}
              aria-label="Подключить Claude через MCP"
              title="Подключить Claude (MCP)"
            >
              <IconCode size={15} />
              <span>MCP</span>
            </button>
            <div className="account-badge" title={user.email}>
              <span className="account-avatar" aria-hidden="true">
                {userInitials(user.email)}
              </span>
              <span className="account-email">{user.email}</span>
            </div>
            <button
              type="button"
              className="icon-btn icon-btn--ghost"
              onClick={handleLogout}
              aria-label="Выйти из аккаунта"
              title="Выйти"
            >
              <IconLogout size={17} />
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="app-main" tabIndex={-1}>
        {page === "week" ? <WeekPage onGoToManage={() => navigate("manage")} /> : null}
        {page === "planner" ? <PlannerPage /> : null}
        {page === "manage" ? <ManagePage /> : null}
      </main>

      <nav className="mobile-tabbar" aria-label="Мобильная навигация">
        {NAV_ITEMS.map(({ id, shortLabel, Icon }) => {
          const active = page === id;
          return (
            <button
              key={id}
              type="button"
              className={`mobile-tab ${active ? "is-active" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={() => navigate(id)}
            >
              <Icon size={20} />
              <span>{shortLabel}</span>
            </button>
          );
        })}
      </nav>
      {mcpModalOpen ? <McpConnectModal onClose={() => setMcpModalOpen(false)} /> : null}
    </div>
  );
}

export default function App() {
  return (
    <ServerGate>
      <AppContent />
    </ServerGate>
  );
}
