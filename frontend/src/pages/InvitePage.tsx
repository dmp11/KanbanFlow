import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";

export function InvitePage() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const token = params.get("token") || "";
  const [msg, setMsg] = useState("Принимаем приглашение...");

  useEffect(() => {
    (async () => {
      try {
        const data = await api(`/projects/invite/${encodeURIComponent(token)}/accept`, { method: "POST" });
        setMsg("Приглашение принято. Переходим к проектам...");
        setTimeout(() => nav("/projects"), 800);
      } catch (e: any) { setMsg(`Ошибка: ${e.message}`); }
    })();
  }, [token, nav]);

  return <div className="container"><div className="card auth-wrap">{msg}</div></div>;
}
