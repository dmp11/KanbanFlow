import { prisma } from "./prisma.js";

export type ProjectRole = "admin" | "editor" | "viewer";

export async function getProjectRole(projectId: string, userId: string): Promise<ProjectRole | null> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { ownerId: true, members: { where: { userId }, select: { role: true } } },
  });
  if (!project) return null;
  if (project.ownerId === userId) return "admin";
  return (project.members[0]?.role as ProjectRole | undefined) ?? null;
}

export async function requireProjectRole(projectId: string, userId: string, allowed: ProjectRole[]) {
  const role = await getProjectRole(projectId, userId);
  if (!role) return { ok: false as const, status: 404, error: "Project not found or access denied" };
  if (!allowed.includes(role)) return { ok: false as const, status: 403, error: "Forbidden" };
  return { ok: true as const, role };
}

export async function getProjectIdByBoard(boardId: string) {
  const board = await prisma.board.findUnique({ where: { id: boardId }, select: { projectId: true } });
  return board?.projectId ?? null;
}

export async function getProjectIdByColumn(columnId: string) {
  const column = await prisma.column.findUnique({
    where: { id: columnId },
    select: { board: { select: { projectId: true } } },
  });
  return column?.board.projectId ?? null;
}

export async function getProjectIdByTask(taskId: string) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: { column: { select: { board: { select: { projectId: true } } } } },
  });
  return task?.column.board.projectId ?? null;
}
