export type User = { id: string; email: string; name: string };
export type Member = { id: string; role: "admin" | "editor" | "viewer"; user: User };
export type Project = { id: string; name: string; ownerId: string; boards: { id: string; name: string }[]; members: Member[] };
export type Task = {
  id: string; title: string; description?: string | null; priority: "low" | "medium" | "high";
  deadline?: string | null; order: number; columnId: string; assigneeId?: string | null;
  assignee?: User | null; _count?: { comments: number; attachments: number };
};
export type Column = { id: string; name: string; order: number; boardId: string; tasks: Task[] };
export type Board = { id: string; name: string; projectId: string; columns: Column[] };
export type Comment = { id: string; text: string; createdAt: string; author: { id: string; name: string } };
export type TaskHistory = { id: string; action: string; changes?: any; createdAt: string; user: { id: string; name: string } };
export type Attachment = { id: string; originalName: string; filename: string; mimeType: string; size: number; createdAt: string };
export type TaskDetails = Task & { comments: Comment[]; attachments: Attachment[]; history: TaskHistory[]; column: { id: string; name: string; boardId: string } };
export type Notification = { id: string; type: string; message: string; readAt?: string | null; createdAt: string; taskId?: string | null };
