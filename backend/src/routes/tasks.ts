import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import path from "path";
import fs from "fs";
import { prisma } from "../lib/prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { ok, fail } from "../lib/http.js";
import { requireAuth } from "../middleware/auth.js";
import { getProjectIdByColumn, getProjectIdByTask, requireProjectRole } from "../lib/permissions.js";
import { publish } from "../services/sse.js";
import { env } from "../lib/env.js";
import { createNotification, notifyMentions } from "../services/notifications.js";

export const tasksRouter = Router();
tasksRouter.use(requireAuth);

const upload = multer({
  dest: path.resolve(env.UPLOAD_DIR),
  limits: { fileSize: 50 * 1024 * 1024 },
});

const taskCreateSchema = z.object({
  columnId: z.string().uuid(),
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  priority: z.enum(["low", "medium", "high"]).optional(),
  deadline: z.string().datetime().optional().nullable(),
  assigneeId: z.string().uuid().optional().nullable(),
});

tasksRouter.post("/", asyncHandler(async (req, res) => {
  const body = taskCreateSchema.parse(req.body);
  const projectId = await getProjectIdByColumn(body.columnId);
  if (!projectId) return fail(res, "Column not found", 404);
  const perm = await requireProjectRole(projectId, req.user!.id, ["admin", "editor"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  const last = await prisma.task.findFirst({ where: { columnId: body.columnId }, orderBy: { order: "desc" } });
  const task = await prisma.task.create({
    data: {
      columnId: body.columnId,
      title: body.title,
      description: body.description ?? null,
      priority: body.priority ?? "medium",
      deadline: body.deadline ? new Date(body.deadline) : null,
      assigneeId: body.assigneeId ?? null,
      order: (last?.order ?? -1) + 1,
      history: { create: { action: "created" as const, userId: req.user!.id, changes: { title: body.title } as any } },
    },
    include: { assignee: { select: { id: true, name: true, email: true } }, _count: { select: { comments: true, attachments: true } } },
  });
  if (task.assigneeId) {
    await createNotification({ userId: task.assigneeId, actorId: req.user!.id, projectId, taskId: task.id, type: "assignment", message: `Вам назначена задача: ${task.title}` });
  }
  publish(projectId, "task.created", { task });
  return ok(res, task, 201);
}));

const taskPatchSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional().nullable(),
  priority: z.enum(["low", "medium", "high"]).optional(),
  deadline: z.string().datetime().optional().nullable(),
  assigneeId: z.string().uuid().optional().nullable(),
  columnId: z.string().uuid().optional(),
  order: z.number().int().min(0).optional(),
});

tasksRouter.patch("/:id", asyncHandler(async (req, res) => {
  const body = taskPatchSchema.parse(req.body);
  const existing = await prisma.task.findUnique({ where: { id: String(req.params.id) }, include: { column: { include: { board: true } } } });
  if (!existing) return fail(res, "Task not found", 404);
  const projectId = existing.column.board.projectId;
  const perm = await requireProjectRole(projectId, req.user!.id, ["admin", "editor"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);

  if (body.columnId) {
    const targetProject = await getProjectIdByColumn(body.columnId);
    if (targetProject !== projectId) return fail(res, "Target column not in project", 400);
  }

  const moved = !!body.columnId && body.columnId !== existing.columnId;
  const old: Record<string, unknown> = {};
  const next: Record<string, unknown> = {};
  for (const key of ["title", "description", "priority", "deadline", "assigneeId", "columnId", "order"] as const) {
    if (body[key] !== undefined) {
      const oldVal = (existing as any)[key];
      const newVal = key === "deadline" && body.deadline ? new Date(body.deadline) : body[key];
      if (String(oldVal) !== String(newVal)) { old[key] = oldVal; next[key] = newVal; }
    }
  }

  const targetColumnId = body.columnId ?? existing.columnId;
  const targetOrder = body.order;

  const updated = await prisma.$transaction(async (tx) => {
    if (targetOrder !== undefined) {
      const destTasks = await tx.task.findMany({
        where: { columnId: targetColumnId, id: { not: existing.id } },
        orderBy: { order: "asc" },
        select: { id: true },
      });
      const idx = Math.max(0, Math.min(targetOrder, destTasks.length));
      destTasks.splice(idx, 0, { id: existing.id });
      for (let i = 0; i < destTasks.length; i++) {
        await tx.task.update({ where: { id: destTasks[i].id }, data: { order: i, ...(destTasks[i].id === existing.id ? { columnId: targetColumnId } : {}) } });
      }
      if (moved) {
        const srcTasks = await tx.task.findMany({ where: { columnId: existing.columnId }, orderBy: { order: "asc" }, select: { id: true } });
        for (let i = 0; i < srcTasks.length; i++) await tx.task.update({ where: { id: srcTasks[i].id }, data: { order: i } });
      }
    }

    return tx.task.update({
      where: { id: String(req.params.id) },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.priority !== undefined ? { priority: body.priority } : {}),
        ...(body.deadline !== undefined ? { deadline: body.deadline ? new Date(body.deadline) : null } : {}),
        ...(body.assigneeId !== undefined ? { assigneeId: body.assigneeId } : {}),
        ...(body.columnId !== undefined && targetOrder === undefined ? { columnId: body.columnId } : {}),
        ...(body.order !== undefined && targetOrder === undefined ? { order: body.order } : {}),
        history: Object.keys(next).length ? { create: { action: (moved ? "moved" : "updated") as "moved" | "updated", userId: req.user!.id, changes: { old: old as any, next: next as any } } } : undefined,
      },
      include: { assignee: { select: { id: true, name: true, email: true } }, _count: { select: { comments: true, attachments: true } } },
    });
  });

  const task = updated;

  if (body.assigneeId && body.assigneeId !== existing.assigneeId) {
    await createNotification({ userId: body.assigneeId, actorId: req.user!.id, projectId, taskId: task.id, type: "assignment", message: `Вам назначена задача: ${task.title}` });
  }

  publish(projectId, moved ? "task.moved" : "task.updated", { task });
  return ok(res, task);
}));

tasksRouter.delete("/:id", asyncHandler(async (req, res) => {
  const projectId = await getProjectIdByTask(String(req.params.id));
  if (!projectId) return fail(res, "Task not found", 404);
  const perm = await requireProjectRole(projectId, req.user!.id, ["admin"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  await prisma.task.delete({ where: { id: String(req.params.id) } });
  publish(projectId, "task.deleted", { taskId: String(req.params.id) });
  return ok(res, { deleted: true });
}));

tasksRouter.post("/:id/comments", asyncHandler(async (req, res) => {
  const body = z.object({ text: z.string().min(1) }).parse(req.body);
  const projectId = await getProjectIdByTask(String(req.params.id));
  if (!projectId) return fail(res, "Task not found", 404);
  const perm = await requireProjectRole(projectId, req.user!.id, ["admin", "editor"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  const comment = await prisma.comment.create({
    data: { taskId: String(req.params.id), authorId: req.user!.id, text: body.text },
    include: { author: { select: { id: true, name: true, email: true } } },
  });
  await prisma.taskHistory.create({ data: { taskId: String(req.params.id), action: "commented" as const, userId: req.user!.id, changes: { commentId: comment.id } as any } } });
  await notifyMentions(body.text, { actorId: req.user!.id, projectId, taskId: String(req.params.id) });
  publish(projectId, "comment.added", { taskId: String(req.params.id), comment });
  return ok(res, comment, 201);
}));

tasksRouter.get("/:id/history", asyncHandler(async (req, res) => {
  const projectId = await getProjectIdByTask(String(req.params.id));
  if (!projectId) return fail(res, "Task not found", 404);
  const perm = await requireProjectRole(projectId, req.user!.id, ["admin", "editor", "viewer"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  const history = await prisma.taskHistory.findMany({
    where: { taskId: String(req.params.id) },
    include: { user: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
  });
  return ok(res, history);
}));

tasksRouter.get("/:id/details", asyncHandler(async (req, res) => {
  const projectId = await getProjectIdByTask(String(req.params.id));
  if (!projectId) return fail(res, "Task not found", 404);
  const perm = await requireProjectRole(projectId, req.user!.id, ["admin", "editor", "viewer"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  const task = await prisma.task.findUnique({
    where: { id: String(req.params.id) },
    include: {
      assignee: { select: { id: true, name: true, email: true } },
      comments: { include: { author: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } },
      attachments: { orderBy: { createdAt: "desc" } },
      history: { include: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: "desc" } },
      column: { select: { id: true, name: true, boardId: true } },
    },
  });
  return ok(res, task);
}));

tasksRouter.post("/:id/attachments", upload.single("file"), asyncHandler(async (req, res) => {
  const projectId = await getProjectIdByTask(String(req.params.id));
  if (!projectId) return fail(res, "Task not found", 404);
  const perm = await requireProjectRole(projectId, req.user!.id, ["admin", "editor"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  const file = req.file;
  if (!file) return fail(res, "File required", 400);
  const count = await prisma.attachment.count({ where: { taskId: String(req.params.id) } });
  if (count >= 10) {
    fs.unlinkSync(file.path);
    return fail(res, "Attachment limit reached", 400);
  }
  const attachment = await prisma.attachment.create({
    data: {
      taskId: String(req.params.id),
      uploaderId: req.user!.id,
      originalName: file.originalname,
      filename: file.filename,
      mimeType: file.mimetype,
      size: file.size,
    },
  });
  publish(projectId, "task.updated", { taskId: String(req.params.id), attachmentAdded: attachment.id });
  return ok(res, attachment, 201);
}));
