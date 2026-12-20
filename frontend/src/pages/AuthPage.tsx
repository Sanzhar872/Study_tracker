import { useId, useRef, useState } from "react";
import { api, setToken } from "../api/client";
import { IconLogo } from "../components/Icons";
import type { User } from "../types";

interface Props {
  onAuthenticated: (user: User) => void;
}

export default function AuthPage({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const emailId = useId();
  const passwordId = useId();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!email.trim()) {
      setError("Введите email для входа");
      emailRef.current?.focus();
      return;
    }
    if (!password) {
      setError("Введите пароль");
      passwordRef.current?.focus();
      return;
    }
    if (mode === "register" && password.length < 6) {
      setError("Пароль должен быть не короче 6 символов");
      passwordRef.current?.focus();
      return;
    }

    setSaving(true);
    try {
      const res =
        mode === "login"
          ? await api.auth.login(email.trim(), password)
          : await api.auth.register(email.trim(), password);
      setToken(res.access_token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(
        err instanceof Error
          ? mode === "login"
            ? "Неверный email или пароль. Проверьте данные и попробуйте снова."
            : err.message.includes("400")
              ? "Этот email уже зарегистрирован. Попробуйте войти."
              : err.message
          : "Не удалось выполнить запрос. Попробуйте ещё раз."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="auth-brand" translate="no">
          <span className="brand-mark">
            <IconLogo size={30} />
          </span>
          <span className="auth-brand-text">Study Tracker</span>
        </div>

        <h1 className="auth-title">
          {mode === "login" ? "Добро пожаловать" : "Создайте аккаунт"}
        </h1>
        <p className="auth-subtitle">
          {mode === "login"
            ? "Войдите, чтобы продолжить отслеживать прогресс учёбы"
            : "Начните вести дневник занятий, таймер и план недели"}
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <div className="form-field">
            <label htmlFor={emailId}>Email</label>
            <input
              ref={emailRef}
              id={emailId}
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com…"
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor={passwordId}>Пароль</label>
            <input
              ref={passwordRef}
              id={passwordId}
              name="password"
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "register" ? "Минимум 6 символов…" : "Введите пароль…"}
              required
            />
          </div>

          {error ? (
            <div className="form-error" role="alert" aria-live="polite">
              {error}
            </div>
          ) : null}

          <button type="submit" className="btn btn-primary auth-submit" disabled={saving}>
            {saving
              ? mode === "login"
                ? "Входим…"
                : "Создаём аккаунт…"
              : mode === "login"
                ? "Войти"
                : "Зарегистрироваться"}
          </button>
        </form>

        <div className="auth-divider" aria-hidden="true" />

        <button
          type="button"
          className="auth-switch"
          onClick={() => {
            setMode((m) => (m === "login" ? "register" : "login"));
            setError(null);
          }}
        >
          {mode === "login" ? "Нет аккаунта? Зарегистрироваться" : "Уже есть аккаунт? Войти"}
        </button>
      </div>
    </main>
  );
}
