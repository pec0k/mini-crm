import { useCallback, useEffect, useState } from "react";
import { api, setUnauthorizedHandler, tokenStore } from "./api";
import Board from "./components/Board";
import Clients from "./components/Clients";
import Login from "./components/Login";
import Report from "./components/Report";
import type { User } from "./types";

type Tab = "board" | "clients" | "report";
const TABS: { id: Tab; label: string }[] = [
  { id: "board", label: "Сделки" },
  { id: "clients", label: "Клиенты" },
  { id: "report", label: "Отчёт" },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(() => tokenStore.get() !== null);
  const [tab, setTab] = useState<Tab>("board");

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!tokenStore.get()) return;
    api
      .me()
      .then(setUser)
      .catch(() => tokenStore.clear())
      .finally(() => setChecking(false));
  }, [logout]);

  if (checking) return <p className="center muted">Загрузка…</p>;
  if (!user) return <Login onLogin={setUser} />;

  return (
    <div className="app">
      <header className="topbar">
        <strong className="brand">Mini CRM</strong>
        <nav>
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? "tab active" : "tab"} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
        <span className="spacer" />
        <span className="muted user">{user.name}</span>
        <button className="btn ghost" onClick={logout}>
          Выйти
        </button>
      </header>
      <main>
        {tab === "board" && <Board />}
        {tab === "clients" && <Clients />}
        {tab === "report" && <Report />}
      </main>
    </div>
  );
}
