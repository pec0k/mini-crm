import { useCallback, useEffect, useState } from "react";
import { api, refreshSession, setUnauthorizedHandler } from "./api";
import Board from "./components/Board";
import Clients from "./components/Clients";
import Integrations from "./components/Integrations";
import Login from "./components/Login";
import Report from "./components/Report";
import ThemeToggle from "./components/ThemeToggle";
import type { User } from "./types";

type Tab = "board" | "clients" | "report" | "integrations";
const TABS: { id: Tab; label: string }[] = [
  { id: "board", label: "Сделки" },
  { id: "clients", label: "Клиенты" },
  { id: "report", label: "Отчёт" },
  { id: "integrations", label: "Интеграции" },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [tab, setTab] = useState<Tab>("board");

  const logout = useCallback(() => {
    void api.logout();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    // Восстанавливаем сессию по refresh-cookie (если она есть)
    let cancelled = false;
    (async () => {
      if (await refreshSession()) {
        try {
          const me = await api.me();
          if (!cancelled) setUser(me);
        } catch {
          /* остаёмся на экране входа */
        }
      }
      if (!cancelled) setChecking(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (checking)
    return (
      <p className="center muted" role="status">
        Загрузка…
      </p>
    );
  if (!user)
    return (
      <>
        <div className="floating-theme">
          <ThemeToggle />
        </div>
        <Login onLogin={setUser} />
      </>
    );

  return (
    <div className="app">
      <a href="#content" className="skip-link">
        Перейти к содержимому
      </a>
      <header className="topbar">
        <strong className="brand">Mini CRM</strong>
        <nav aria-label="Разделы">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={tab === t.id ? "tab active" : "tab"}
              aria-current={tab === t.id ? "page" : undefined}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <span className="spacer" />
        <span className="muted user">{user.name}</span>
        <ThemeToggle />
        <button className="btn ghost" onClick={logout}>
          Выйти
        </button>
      </header>
      <main id="content" tabIndex={-1}>
        {tab === "board" && <Board />}
        {tab === "clients" && <Clients />}
        {tab === "report" && <Report />}
        {tab === "integrations" && <Integrations />}
      </main>
    </div>
  );
}
