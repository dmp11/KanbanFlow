import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler.js";
import { ok } from "../lib/http.js";
import { requireAuth } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get("/", asyncHandler(async (req, res) => {
  // MVP-min: also generate deadline notifications on read for simplicity
  const now = new Date();
  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const dueTasks = await prisma.task.findMany({
    where: {
      assigneeId: req.user!.id,
      deadline: { gt: now, lte: in24h },
    },
    select: { id: true, title: true, column: { select: { board: { select: { projectId: true } } } } },
  });
  for (const task of dueTasks) {
    const exists = await prisma.notification.findFirst({ where: { userId: req.user!.id, taskId: task.id, type: "deadline" } });
    if (!exists) {
      await prisma.notification.create({
        data: {
          userId: req.user!.id,
          projectId: task.column.board.projectId,
          taskId: task.id,
          type: "deadline",
          message: `Дедлайн скоро: ${task.title}`,
        },
      });
    }
  }

  const notifications = await prisma.notification.findMany({
    where: { userId: req.user!.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return ok(res, notifications);
}));

notificationsRouter.post("/:id/read", asyncHandler(async (req, res) => {
  await prisma.notification.updateMany({ where: { id: String(req.params.id), userId: req.user!.id }, data: { readAt: new Date() } });
  return ok(res, { read: true });
}));
