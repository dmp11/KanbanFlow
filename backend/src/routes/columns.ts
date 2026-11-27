import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { ok, fail } from "../lib/http.js";
import { requireAuth } from "../middleware/auth.js";
import { getProjectIdByBoard, getProjectIdByColumn, requireProjectRole } from "../lib/permissions.js";
import { publish } from "../services/sse.js";

export const columnsRouter = Router();
columnsRouter.use(requireAuth);

columnsRouter.post("/", asyncHandler(async (req, res) => {
  const body = z.object({ boardId: z.string().uuid(), name: z.string().min(1) }).parse(req.body);
  const projectId = await getProjectIdByBoard(body.boardId);
  if (!projectId) return fail(res, "Board not found", 404);
  const perm = await requireProjectRole(projectId, req.user!.id, ["admin", "editor"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  const last = await prisma.column.findFirst({ where: { boardId: body.boardId }, orderBy: { order: "desc" } });
  const column = await prisma.column.create({ data: { boardId: body.boardId, name: body.name, order: (last?.order ?? -1) + 1 } });
  publish(projectId, "column.updated", { action: "created", column });
  return ok(res, column, 201);
}));

columnsRouter.patch("/:id", asyncHandler(async (req, res) => {
  const body = z.object({ name: z.string().min(1) }).parse(req.body);
  const projectId = await getProjectIdByColumn(String(req.params.id));
  if (!projectId) return fail(res, "Column not found", 404);
  const perm = await requireProjectRole(projectId, req.user!.id, ["admin", "editor"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  const column = await prisma.column.update({ where: { id: String(req.params.id) }, data: { name: body.name } });
  publish(projectId, "column.updated", { action: "renamed", column });
  return ok(res, column);
}));

columnsRouter.patch("/:id/order", asyncHandler(async (req, res) => {
  const body = z.object({ columnIds: z.array(z.string().uuid()).min(1) }).parse(req.body);
  const projectId = await getProjectIdByColumn(String(req.params.id));
  if (!projectId) return fail(res, "Column not found", 404);
  const perm = await requireProjectRole(projectId, req.user!.id, ["admin", "editor"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  await prisma.$transaction(body.columnIds.map((id, order) => prisma.column.update({ where: { id }, data: { order } })));
  publish(projectId, "column.updated", { action: "reordered", columnIds: body.columnIds });
  return ok(res, { reordered: true });
}));

columnsRouter.delete("/:id", asyncHandler(async (req, res) => {
  const projectId = await getProjectIdByColumn(String(req.params.id));
  if (!projectId) return fail(res, "Column not found", 404);
  const perm = await requireProjectRole(projectId, req.user!.id, ["admin"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  await prisma.column.delete({ where: { id: String(req.params.id) } });
  publish(projectId, "column.updated", { action: "deleted", columnId: String(req.params.id) });
  return ok(res, { deleted: true });
}));

