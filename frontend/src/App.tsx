import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { api, clearTokens, getTokens } from "./api";
import { AuthPage } from "./pages/AuthPage";
import { ProjectsPage } from "./pages/ProjectsPage";
import { BoardPage } from "./pages/BoardPage";
import { InvitePage } from "./pages/InvitePage";
import { ResetPasswordPage } from "./pages/ResetPasswordPage";
import type { User } from "./types";

function Protected({ children }: { children: JSX.Element }) {
  const { accessToken } = getTokens();
  if (!accessToken) return <Navigate to="/login" replace />;
  return children;
}

export function App() {
  const [user, setUser] = useState<User | null>(() => {
    const raw = localStorage.getItem("user");
    return raw ? JSON.parse(raw) : null;
  });
  const nav = useNavigate();

  useEffect(() => {
    if (user) localStorage.setItem("user", JSON.stringify(user));
    else localStorage.removeItem("user");
  }, [user]);

  async function logout() {
    const refreshToken = localStorage.getItem("refreshToken");
    try { if (refreshToken) await api("/auth/logout", { method: "POST", body: JSON.stringify({ refreshToken }) }); } catch {}
    clearTokens();
    setUser(null);
    nav("/login");
  }

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="brand">Kanban<span style={{ color: "var(--kf-ultra)" }}>Flow</span></div>
        <div className="top-actions">
          {user && <span className="muted">{user.name}</span>}
          {user && <button className="btn" onClick={() => nav("/projects")}>Проекты</button>}
          {user && <button className="btn" onClick={logout}>Выйти</button>}
        </div>
      </div>
      <Routes>
        <Route path="/login" element={<AuthPage mode="login" onAuth={setUser} />} />
        <Route path="/register" element={<AuthPage mode="register" onAuth={setUser} />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/invite" element={<Protected><InvitePage /></Protected>} />
        <Route path="/projects" element={<Protected><ProjectsPage /></Protected>} />
        <Route path="/boards/:boardId" element={<Protected><BoardPage user={user} /></Protected>} />
        <Route path="*" element={<Navigate to={getTokens().accessToken ? "/projects" : "/login"} replace />} />
      </Routes>
    </div>
  );
}
