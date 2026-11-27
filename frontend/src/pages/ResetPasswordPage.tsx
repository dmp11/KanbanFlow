import { FormEvent, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const token = params.get("token") || "";
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/auth/password-reset/confirm", { method: "POST", body: JSON.stringify({ token, password }) });
      alert("Пароль обновлен. Войдите снова.");
      nav("/login");
    } catch (err: any) { setError(err.message); }
  }

  return (
    <div className="container">
      <form className="card auth-wrap stack" onSubmit={submit}>
        <h1>Новый пароль</h1>
        <input className="input" type="password" minLength={8} placeholder="Новый пароль (мин. 8 символов)" value={password} onChange={e => setPassword(e.target.value)} />
        {error && <div className="error">{error}</div>}
        <button className="btn primary" disabled={!token}>Сохранить</button>
      </form>
    </div>
  );
}
