import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { DndContext, PointerSensor, closestCorners, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import ReactMarkdown from "react-markdown";
import { api, assetUrl, sseUrl } from "../api";
import type { Board, Column, Task, TaskDetails, User, Notification } from "../types";

function priorityLabel(p: string) { return p === "high" ? "Срочно" : p === "low" ? "Низкий" : "Средний"; }
function isOverdue(t: Task) { return !!t.deadline && new Date(t.deadline).getTime() < Date.now(); }

function TaskCard({ task, onOpen }: { task: Task; onOpen: (t: Task) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, data: { task } });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };
  return (
    <div ref={setNodeRef} style={style} className={`task-card ${isOverdue(task) ? "overdue" : ""}`} onClick={() => onOpen(task)} {...attributes} {...listeners}>
      <div className="task-title">{task.title}</div>
      <div className="meta">
        <span className={`badge ${task.priority}`}>{priorityLabel(task.priority)}</span>
        {task.deadline && <span>{new Date(task.deadline).toLocaleDateString()}</span>}
        {task.assignee && <span className="avatar" title={task.assignee.name}>{task.assignee.name.slice(0,1).toUpperCase()}</span>}
        <span>💬 {task._count?.comments ?? 0}</span>
        <span>📎 {task._count?.attachments ?? 0}</span>
      </div>
    </div>
  );
}

function ColumnView({ column, tasks, onOpen, onCreate, canEdit }: { column: Column; tasks: Task[]; onOpen: (t: Task) => void; onCreate: (columnId: string, title: string) => void; canEdit: boolean }) {
  const { setNodeRef } = useDroppable({ id: column.id, data: { columnId: column.id } });
  const [title, setTitle] = useState("");
  return (
    <div className="column" ref={setNodeRef}>
      <div className="column-header">
        <div className="column-title">{column.name}</div>
        <span className="pill">{tasks.length}</span>
      </div>
      <SortableContext items={tasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
        <div className="task-list">
          {tasks.map(task => <TaskCard key={task.id} task={task} onOpen={onOpen} />)}
        </div>
      </SortableContext>
      {canEdit && <div className="row" style={{ marginTop: 10 }}>
        <input className="input" placeholder="Новая задача" value={title} onChange={e => setTitle(e.target.value)} />
        <button className="btn" onClick={() => { if (title.trim()) { onCreate(column.id, title.trim()); setTitle(""); } }}>+</button>
      </div>}
    </div>
  );
}

function TaskModal({ task, board, canEdit, onClose, onSaved }: { task: Task; board: Board; canEdit: boolean; onClose: () => void; onSaved: () => void }) {
  const [details, setDetails] = useState<TaskDetails | null>(null);
  const [tab, setTab] = useState<"comments" | "attachments" | "history">("comments");
  const [comment, setComment] = useState("");
  const [err, setErr] = useState("");
  const members = (board as any).members || []; // board endpoint doesn't include members; we'll fetch separately in page if needed

  async function load() {
    try { setDetails(await api(`/tasks/${task.id}/details`)); } catch (e: any) { setErr(e.message); }
  }
  useEffect(() => { load(); }, [task.id]);

  async function savePatch(patch: any) {
    try { await api(`/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify(patch) }); await load(); onSaved(); } catch (e: any) { setErr(e.message); }
  }
  async function addComment() {
    if (!comment.trim()) return;
    try { await api(`/tasks/${task.id}/comments`, { method: "POST", body: JSON.stringify({ text: comment }) }); setComment(""); await load(); onSaved(); } catch (e: any) { setErr(e.message); }
  }
  async function uploadFile(file: File) {
    const fd = new FormData(); fd.append("file", file);
    try { await api(`/tasks/${task.id}/attachments`, { method: "POST", body: fd }); await load(); onSaved(); } catch (e: any) { setErr(e.message); }
  }

  if (!details) return <div className="modal-backdrop" onClick={onClose}><div className="modal" onClick={e => e.stopPropagation()}><div className="modal-body">Загрузка...</div></div></div>;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ flex: 1 }}>
            {canEdit ? <input className="input" value={details.title} onChange={e => setDetails({ ...details, title: e.target.value })} onBlur={() => details.title !== task.title && savePatch({ title: details.title })} /> : <h2 style={{ margin: 0 }}>{details.title}</h2>}
            <div className="muted" style={{ marginTop: 6 }}>Колонка: {details.column.name}</div>
          </div>
          <button className="btn" onClick={onClose}>Закрыть</button>
        </div>
        <div className="modal-body">
          <div>
            <div className="section">
              <h4>Описание (Markdown)</h4>
              {canEdit ? <textarea className="textarea" value={details.description || ""} onChange={e => setDetails({ ...details, description: e.target.value })} onBlur={() => savePatch({ description: details.description || null })} /> : <div className="list-item"><ReactMarkdown>{details.description || "_Нет описания_"}</ReactMarkdown></div>}
            </div>
            <div className="tabs">
              {(["comments","attachments","history"] as const).map(t => <button key={t} className={`tab ${tab===t?"active":""}`} onClick={() => setTab(t)}>{t==="comments"?"Комментарии":t==="attachments"?"Вложения":"История"}</button>)}
              {(["comments","attachments","history"] as const).map(t => <button key={t} className={`tab ${tab===t?"active":""}`} onClick={() => setTab(t)}>{t==="comments"?"Комментарии":t==="attachments"?"Вложения":"История"}</button>)}
            {tab === "comments" && <div className="section stack">
              <div className="list">{details.comments.map(c => <div key={c.id} className="list-item"><div style={{ fontWeight: 600 }}>{c.author.name} <span className="muted" style={{ fontWeight: 400 }}>{new Date(c.createdAt).toLocaleString()}</span></div><div>{c.text}</div></div>)}</div>
              {canEdit && <div className="stack"><textarea className="textarea" value={comment} onChange={e => setComment(e.target.value)} placeholder="Комментарий, можно @имя" /><button className="btn primary" onClick={addComment}>Добавить</button></div>}
              {canEdit && <div className="stack"><textarea className="textarea" value={comment} onChange={e => setComment(e.target.value)} placeholder="Комментарий, можно @имя" /><button className="btn primary" onClick={addComment}>Добавить</button></div>}
            {tab === "attachments" && <div className="section stack">
              <div className="list">{details.attachments.map(a => <a key={a.id} className="list-item" href={assetUrl(`/uploads/${a.filename}`)} target="_blank" rel="noreferrer">{a.originalName} <span className="muted">({Math.round(a.size/1024)} KB)</span></a>)}</div>
              {canEdit && <input type="file" onChange={e => { const f = e.target.files?.[0]; if (f) uploadFile(f); e.currentTarget.value = ""; }} />}
              <div className="muted">До 50 МБ, до 10 файлов на задачу.</div>
              <div className="muted">До 50 МБ, до 10 файлов на задачу.</div>
            {tab === "history" && <div className="section list">{details.history.map(h => <div key={h.id} className="list-item"><div style={{ fontWeight: 600 }}>{h.user.name} ? {h.action}</div><div className="muted">{new Date(h.createdAt).toLocaleString()}</div><pre style={{ margin: "8px 0 0", whiteSpace: "pre-wrap", fontSize: 12 }}>{JSON.stringify(h.changes, null, 2)}</pre></div>)}</div>}
          </div>
          <div>
            <div className="section stack">
              <h4>Параметры</h4>
              <h4>Параметры</h4>
              <label className="stack"><span className="muted">Приоритет</span>
                  <option value="low">Низкий</option><option value="medium">Средний</option><option value="high">Срочно</option>
                  <option value="low">Низкий</option><option value="medium">Средний</option><option value="high">Срочно</option>
              </label>
              <label className="stack"><span className="muted">Дедлайн</span>
              <label className="stack"><span className="muted">Дедлайн</span>
              </label>
              <label className="stack"><span className="muted">Исполнитель (ID)</span>
              <label className="stack"><span className="muted">Исполнитель (ID)</span>
                <input className="input" disabled={!canEdit} value={details.assigneeId || ""} placeholder="UUID пользователя" onChange={e => setDetails({ ...details, assigneeId: e.target.value })} onBlur={() => savePatch({ assigneeId: details.assigneeId || null })} />
              <div className="muted">Для MVP назначение по ID участника; список участников доступен через API проекта.</div>
              <div className="muted">Для MVP назначение по ID участника; список участников доступен через API проекта.</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
export function BoardPage({ user }: { user: User | null }) {
  const { boardId } = useParams();
  const [board, setBoard] = useState<Board | null>(null);
  const [projectRole, setProjectRole] = useState<"admin"|"editor"|"viewer">("viewer");
  const [members, setMembers] = useState<any[]>([]);
  const [selected, setSelected] = useState<Task | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [deadlineFilter, setDeadlineFilter] = useState("");
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showBell, setShowBell] = useState(false);

  const canEdit = projectRole === "admin" || projectRole === "editor";
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  async function load() {
    if (!boardId) return;
    try {
      const b = await api(`/boards/${boardId}`);
      setBoard(b);
      const projects = await api("/projects");
      const project = projects.find((p: any) => p.boards.some((x: any) => x.id === boardId));
      if (project) {
        const me = project.members.find((m: any) => m.user.id === user?.id);
        setProjectRole(me?.role || (project.ownerId === user?.id ? "admin" : "viewer"));
        setMembers(project.members);
      }
    } catch (e: any) { setError(e.message); }
  }

  async function loadNotifications() {
    try { setNotifications(await api("/notifications")); } catch {}
  }

  useEffect(() => { load(); loadNotifications(); }, [boardId]);
  useEffect(() => {
    if (!board?.projectId) return;
    const es = new EventSource(sseUrl(board.projectId));
    const onAny = () => { load(); loadNotifications(); };
    ["task.created","task.updated","task.moved","task.deleted","comment.added","column.updated"].forEach(ev => es.addEventListener(ev, onAny));
    es.onerror = () => {};
    return () => es.close();
  }, [board?.projectId]);

  async function createTask(columnId: string, title: string) {
    try { await api("/tasks", { method: "POST", body: JSON.stringify({ columnId, title }) }); await load(); }
    catch (e: any) { setError(e.message); }
  }

  function findTask(taskId: string) {
    for (const c of board?.columns || []) for (const t of c.tasks) if (t.id === taskId) return { task: t, column: c };
    return null;
  }

  async function onDragEnd(event: DragEndEvent) {
    if (!board || !canEdit) return;
    const activeId = String(event.active.id);
    const overId = event.over ? String(event.over.id) : null;
    if (!overId || activeId === overId) return;
    const from = findTask(activeId);
    if (!from) return;
    let toColumnId = overId;
    const overTask = findTask(overId);
    if (overTask) toColumnId = overTask.column.id;
    const sourceCol = board.columns.find(c => c.id === from.column.id)!;
    const destCol = board.columns.find(c => c.id === toColumnId);
    if (!destCol) return;

    const sourceTasks = [...sourceCol.tasks].sort((a,b)=>a.order-b.order);
    const destTasks = sourceCol.id === destCol.id ? sourceTasks : [...destCol.tasks].sort((a,b)=>a.order-b.order);
    const oldIndex = sourceTasks.findIndex(t => t.id === activeId);
    const [moved] = sourceTasks.splice(oldIndex, 1);
    const overIndex = overTask ? destTasks.findIndex(t => t.id === overId) : destTasks.length;
    destTasks.splice(overIndex < 0 ? destTasks.length : overIndex, 0, { ...moved, columnId: destCol.id });

    const newBoard: Board = {
      ...board,
      columns: board.columns.map(c => {
        if (c.id === sourceCol.id && c.id === destCol.id) return { ...c, tasks: destTasks.map((t,i)=>({ ...t, order: i })) };
        if (c.id === sourceCol.id) return { ...c, tasks: sourceTasks.map((t,i)=>({ ...t, order: i })) };
        if (c.id === destCol.id) return { ...c, tasks: destTasks.map((t,i)=>({ ...t, order: i })) };
        return c;
      }),
    };
    setBoard(newBoard);
    try {
      await api(`/tasks/${activeId}`, { method: "PATCH", body: JSON.stringify({ columnId: destCol.id, order: Math.max(0, overIndex) }) });
      await load();
    } catch (e: any) { setError(e.message); await load(); }
  }

  const filteredColumns = useMemo(() => {
    if (!board) return [];
    const q = query.toLowerCase();
    return board.columns.map(col => ({
      ...col,
      tasks: col.tasks.filter(t => {
        if (q && !(t.title.toLowerCase().includes(q) || (t.description || "").toLowerCase().includes(q))) return false;
        if (assigneeFilter && t.assigneeId !== assigneeFilter) return false;
        if (priorityFilter && t.priority !== priorityFilter) return false;
        if (deadlineFilter === "overdue" && !isOverdue(t)) return false;
        if (deadlineFilter === "upcoming" && (!t.deadline || isOverdue(t))) return false;
        return true;
      }).sort((a,b)=>a.order-b.order)
    }));
  }, [board, query, assigneeFilter, priorityFilter, deadlineFilter]);

  async function markRead(id: string) {
    try { await api(`/notifications/${id}/read`, { method: "POST" }); loadNotifications(); } catch {}
  }

  if (!board) return <div className="container">Загрузка доски...</div>;
  if (!board) return <div className="container">Загрузка доски...</div>;

  return (
    <div className="container">
      <div className="board-header">
        <div>
          <h2 style={{ margin: 0 }}>{board.name}</h2>
          <div className="muted">Роль: {projectRole}. Поток задач, фильтры, SSE-обновления.</div>
          <div className="muted">Роль: {projectRole}. Поток задач, фильтры, SSE-обновления.</div>
        <div className="filters">
          <input className="input" style={{ width: 220 }} placeholder="Поиск..." value={query} onChange={e => setQuery(e.target.value)} />
          <input className="input" style={{ width: 220 }} placeholder="Поиск..." value={query} onChange={e => setQuery(e.target.value)} />
            <option value="">Все исполнители</option>
            <option value="">Все исполнители</option>
          </select>
          <select className="select" style={{ width: 140 }} value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)}>
            <option value="">Любой приоритет</option><option value="low">Низкий</option><option value="medium">Средний</option><option value="high">Срочно</option>
            <option value="">Любой приоритет</option><option value="low">Низкий</option><option value="medium">Средний</option><option value="high">Срочно</option>
          <select className="select" style={{ width: 150 }} value={deadlineFilter} onChange={e => setDeadlineFilter(e.target.value)}>
            <option value="">Любой дедлайн</option><option value="overdue">Просрочен</option><option value="upcoming">Предстоящий</option>
          </select>
          <div className="bell">
            <button className="btn" onClick={() => setShowBell(v => !v)}>Колокольчик {unread > 0 && <span className="bell-count">{unread}</span>}</button>
            {showBell && <div className="dropdown">
              {notifications.length === 0 && <div className="muted">Нет уведомлений</div>}
              {notifications.map(n => <div key={n.id} className="list-item" style={{ opacity: n.readAt ? 0.65 : 1 }}>
                <div style={{ fontWeight: 600 }}>{n.type}</div>
                <div className="row" style={{ justifyContent: "space-between" }}><span className="muted">{new Date(n.createdAt).toLocaleString()}</span>{!n.readAt && <button className="btn" onClick={() => markRead(n.id)">Прочитано</button>}</div>
              </div>)}
            </div>}
          </div>
        </div>
      </div>
      {!canEdit && <div className="notice" style={{ marginBottom: 12 }}>Режим наблюдателя: мутации отключены.</div>}
      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={onDragEnd}>
        <div className="board">
          {filteredColumns.map(col => (
            <ColumnView key={col.id} column={col} tasks={col.tasks} onOpen={setSelected} onCreate={createTask} canEdit={canEdit} />
          ))}
        </div>
      </DndContext>
      {selected && <TaskModal task={selected} board={board} canEdit={canEdit} onClose={() => setSelected(null)} onSaved={load} />}
    </div>
  );
}
