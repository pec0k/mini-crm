import { FormEvent, useState } from "react";
import { api, tokenStore } from "../api";
import type { User } from "../types";

export default function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "register") await api.register(email, name, password);
      const { access_token } = await api.login(email, password);
      tokenStore.set(access_token);
      onLogin(await api.me());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card login" onSubmit={submit}>
      <h1>Mini CRM</h1>
      <p className="muted">Учебно-демонстрационный проект</p>
      <label>
        Email
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      {mode === "register" && (
        <label>
          Имя
          <input required value={name} onChange={(e) => setName(e.target.value)} />
        </label>
      )}
      <label>
        Пароль (от 8 символов)
        <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={busy}>
        {mode === "login" ? "Войти" : "Зарегистрироваться"}
      </button>
      <button type="button" className="btn ghost" onClick={() => setMode(mode === "login" ? "register" : "login")}>
        {mode === "login" ? "Нет аккаунта? Регистрация" : "Уже есть аккаунт? Вход"}
      </button>
    </form>
  );
}
