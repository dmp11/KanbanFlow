import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, setTokens } from "../api";
import type { User } from "../types";

export function AuthPage({ mode, onAuth }: { mode: "login" | "register"; onAuth: (u: User) => void }) {
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(""); setLoading(true);
    try {
      const path = mode === "login" ? "/auth/login" : "/auth/register";
      const body = mode === "login" ? { email, password } : { email, password, name };
      const data = await api(path, { method: "POST", body: JSON.stringify(body) });
      setTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
      onAuth(data.user);
      nav("/projects");
    } catch (err: any) { setError(err.message); } finally { setLoading(false); }
  }

  async function requestReset() {
    if (!email) return setError("Введите email для восстановления");
    setError("");
    try { await api("/auth/password-reset/request", { method: "POST", body: JSON.stringify({ email }) }); alert("Если email существует, ссылка для сброса записана в лог сервера (MVP)."); }
    catch (err: any) { setError(err.message); }
  }

  return (
    <div className="container">
      <form className="card auth-wrap stack" onSubmit={submit}>
        <div className="muted" style={{ font: "600 10px var(--kf-font-mono)", letterSpacing: ".26em", textTransform: "uppercase", color: "var(--kf-ultra)" }}>KanbanFlow / доступ</div>
        <h1>{mode === "login" ? "Вход" : "Регистрация"}</h1>
        <div className="muted">Трекер задач для проектной команды. Больше движения — меньше отчётов.</div>
        {mode === "register" && <input className="input" placeholder="Имя" value={name} onChange={e => setName(e.target.value)} required />}
        <input className="input" placeholder="Email" type="email" value={email} onChange={e => setEmail(e.target.value)} required />
        <input className="input" placeholder="Пароль" type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={8} />
        {error && <div className="error">{error}</div>}
        <button className="btn primary" disabled={loading}>{loading ? "..." : mode === "login" ? "Войти" : "Создать аккаунт"}</button>
        {mode === "login" ? (
          <div className="row" style={{ justifyContent: "space-between" }}>
            <Link to="/register">Регистрация</Link>
            <button type="button" className="btn" onClick={requestReset}>Забыли пароль?</button>
          </div>
        ) : <Link to="/login">Уже есть аккаунт? Войти</Link>}
      </form>
    </div>
  );
}
