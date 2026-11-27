import { FormEvent, useState } from "react";
import { api } from "../api";
import type { User } from "../types";
import { ErrorBanner, errText } from "./ui";

type Mode = "login" | "register" | "forgot" | "reset";

function resetTokenFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get("reset_token");
}

export default function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [resetToken, setResetToken] = useState(resetTokenFromUrl);
  const [mode, setMode] = useState<Mode>(resetToken ? "reset" : "login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  function switchTo(m: Mode) {
    setMode(m);
    setError("");
    setInfo("");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    setBusy(true);
    try {
      if (mode === "forgot") {
        setInfo((await api.forgotPassword(email)).detail);
      } else if (mode === "reset" && resetToken) {
        await api.resetPassword(resetToken, password);
        window.history.replaceState(null, "", window.location.pathname);
        setResetToken(null);
        setPassword("");
        setMode("login");
        setInfo("Пароль изменён. Войдите с новым паролем.");
      } else {
        if (mode === "register") await api.register(email, name, password);
        await api.login(email, password);
        onLogin(await api.me());
      }
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  const title = { login: "Вход", register: "Регистрация", forgot: "Сброс пароля", reset: "Новый пароль" }[mode];

  return (
    <main className="login-wrap">
      <form className="card login" onSubmit={submit} aria-labelledby="login-title">
        <h1 id="login-title">Mini CRM</h1>
        <p className="muted">Учебно-демонстрационный проект · {title}</p>
        {mode !== "reset" && (
          <label>
            Email
            <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        )}
        {mode === "register" && (
          <label>
            Имя
            <input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        {mode !== "forgot" && (
          <label>
            {mode === "reset" ? "Новый пароль (от 8 символов)" : "Пароль (от 8 символов)"}
            <input
              type="password"
              required
              minLength={8}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}
        <ErrorBanner message={error} />
        {info && (
          <p className="banner ok" role="status">
            {info}
          </p>
        )}
        <button className="btn primary" disabled={busy}>
          {{ login: "Войти", register: "Зарегистрироваться", forgot: "Отправить ссылку", reset: "Сохранить пароль" }[mode]}
        </button>
        {mode === "login" && (
          <>
            <button type="button" className="btn ghost" onClick={() => switchTo("register")}>
              Нет аккаунта? Регистрация
            </button>
            <button type="button" className="btn ghost" onClick={() => switchTo("forgot")}>
              Забыли пароль?
            </button>
          </>
        )}
        {mode !== "login" && (
          <button type="button" className="btn ghost" onClick={() => switchTo("login")}>
            Назад ко входу
          </button>
        )}
      </form>
    </main>
  );
}
