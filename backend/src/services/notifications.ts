import { prisma } from "../lib/prisma.js";
import { NotificationType } from "@prisma/client";

export async function createNotification(input: {
  userId: string;
  actorId?: string;
  projectId: string;
  taskId?: string;
  type: NotificationType;
  message: string;
}) {
  if (input.userId === input.actorId) return;
  await prisma.notification.create({ data: input });
}

export async function notifyMentions(text: string, ctx: { actorId: string; projectId: string; taskId: string }) {
  const names = Array.from(new Set((text.match(/@([\p{L}\p{N}_.-]+)/gu) ?? []).map((m) => m.slice(1))));
  if (!names.length) return;
  const members = await prisma.projectMember.findMany({
    where: { projectId: ctx.projectId, user: { name: { in: names } } },
    include: { user: { select: { id: true, name: true } } },
  });
  await Promise.all(members.map((m) => createNotification({
    userId: m.userId, actorId: ctx.actorId, projectId: ctx.projectId, taskId: ctx.taskId,
    type: "mention", message: `Вас упомянули в задаче`,
  })));
}
