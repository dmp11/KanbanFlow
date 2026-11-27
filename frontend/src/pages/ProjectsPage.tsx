import { FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import type { Project } from "../types";

export function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const nav = useNavigate();

  async function load() {
    try { setProjects(await api("/projects")); } catch (e: any) { setError(e.message); }
  }
  useEffect(() => { load(); }, []);

  async function createProject(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const project = await api("/projects", { method: "POST", body: JSON.stringify({ name }) });
      setName("");
      setProjects(p => [project, ...p]);
    } catch (e: any) { setError(e.message); }
  }

  async function invite(projectId: string) {
    try {
      const data = await api(`/projects/${projectId}/invite`, { method: "POST", body: JSON.stringify({}) });
      await navigator.clipboard.writeText(data.inviteLink);
      alert("Пригласительная ссылка скопирована в буфер обмена:\n" + data.inviteLink);
    } catch (e: any) { alert(e.message); }
  }

  return (
    <div className="container stack">
      <div className="card" style={{ padding: 20 }}>
        <h2 style={{ marginTop: 0 }}>Проекты</h2>
        <form className="row" onSubmit={createProject}>
          <input className="input" placeholder="Название проекта" value={name} onChange={e => setName(e.target.value)} />
          <button className="btn primary" type="submit">Создать</button>
        </form>
        {error && <div className="error" style={{ marginTop: 8 }}>{error}</div>}
      </div>
      <div className="projects-grid">
        {projects.map(p => (
          <div className="card project-card stack" key={p.id}>
            <div>
              <div style={{ fontWeight: 700, fontSize: "1.05rem" }}>{p.name}</div>
              <div className="muted">{p.members?.length || 0} участников · {p.boards?.length || 0} досок</div>
            </div>
            <div className="row" style={{ flexWrap: "wrap" }}>
              {p.boards?.[0] && <button className="btn primary" onClick={() => nav(`/boards/${p.boards[0].id}`)}>Открыть доску</button>}
              <button className="btn" onClick={() => invite(p.id)}>Invite-ссылка</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
