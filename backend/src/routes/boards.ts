import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { ok, fail } from "../lib/http.js";
import { requireAuth } from "../middleware/auth.js";
import { requireProjectRole } from "../lib/permissions.js";

export const boardsRouter = Router();
boardsRouter.use(requireAuth);

boardsRouter.get("/:boardId", asyncHandler(async (req, res) => {
  const board = await prisma.board.findUnique({
    where: { id: String(req.params.boardId) },
    include: {
      columns: {
        orderBy: { order: "asc" },
        include: {
          tasks: {
            orderBy: { order: "asc" },
            include: {
              assignee: { select: { id: true, name: true, email: true } },
              _count: { select: { comments: true, attachments: true } },
            },
          },
        },
      },
    },
  });
  if (!board) return fail(res, "Board not found", 404);
  const perm = await requireProjectRole(board.projectId, req.user!.id, ["admin", "editor", "viewer"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  return ok(res, board);
}));

boardsRouter.post("/", asyncHandler(async (req, res) => {
  const body = z.object({ projectId: z.string().uuid(), name: z.string().min(1) }).parse(req.body);
  const perm = await requireProjectRole(body.projectId, req.user!.id, ["admin", "editor"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  const board = await prisma.board.create({
    data: {
      projectId: body.projectId,
      name: body.name,
      columns: { create: [{ name: "To Do", order: 0 }, { name: "In Progress", order: 1 }, { name: "Done", order: 2 }] },
    },
    include: { columns: { orderBy: { order: "asc" } } },
  });
  return ok(res, board, 201);
}));
