import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { ok, fail } from "../lib/http.js";
import { requireAuth } from "../middleware/auth.js";
import { requireProjectRole } from "../lib/permissions.js";
import { randomToken, hashToken } from "../lib/auth.js";
import { env } from "../lib/env.js";

export const projectsRouter = Router();
projectsRouter.use(requireAuth);

projectsRouter.get("/", asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const projects = await prisma.project.findMany({
    where: { OR: [{ ownerId: userId }, { members: { some: { userId } } }] },
    include: {
      owner: { select: { id: true, name: true, email: true } },
      members: { include: { user: { select: { id: true, name: true, email: true } } } },
      boards: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return ok(res, projects);
}));

projectsRouter.post("/", asyncHandler(async (req, res) => {
  const { name } = z.object({ name: z.string().min(1) }).parse(req.body);
  const userId = req.user!.id;
  const project = await prisma.project.create({
    data: {
      name,
      ownerId: userId,
      members: { create: { userId, role: "admin" } },
      boards: {
        create: {
          name: "Main",
          columns: { create: [{ name: "To Do", order: 0 }, { name: "In Progress", order: 1 }, { name: "Done", order: 2 }] },
        },
      },
    },
    include: { boards: { include: { columns: true } }, members: true },
  });
  return ok(res, project, 201);
}));

projectsRouter.patch("/:id", asyncHandler(async (req, res) => {
  const { name } = z.object({ name: z.string().min(1) }).parse(req.body);
  const perm = await requireProjectRole(String(req.params.id), req.user!.id, ["admin"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  const project = await prisma.project.update({ where: { id: String(req.params.id) }, data: { name } });
  return ok(res, project);
}));

projectsRouter.delete("/:id", asyncHandler(async (req, res) => {
  const perm = await requireProjectRole(String(req.params.id), req.user!.id, ["admin"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  await prisma.project.delete({ where: { id: String(req.params.id) } });
  return ok(res, { deleted: true });
}));

projectsRouter.get("/:id/members", asyncHandler(async (req, res) => {
  const perm = await requireProjectRole(String(req.params.id), req.user!.id, ["admin", "editor", "viewer"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  const members = await prisma.projectMember.findMany({
    where: { projectId: String(req.params.id) },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { user: { name: "asc" } },
  });
  return ok(res, members);
}));

projectsRouter.post("/:id/invite", asyncHandler(async (req, res) => {
  const perm = await requireProjectRole(String(req.params.id), req.user!.id, ["admin"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);
  const { email } = z.object({ email: z.string().email().optional() }).parse(req.body ?? {});
  const token = randomToken();
  await prisma.invite.create({
    data: {
      projectId: String(req.params.id),
      tokenHash: hashToken(token),
      role: "editor",
      email,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });
  return ok(res, { inviteLink: `${env.CORS_ORIGIN}/invite?token=${token}` }, 201);
}));

projectsRouter.post("/invite/:token/accept", asyncHandler(async (req, res) => {
  const tokenHash = hashToken(String(req.params.token));
  const invite = await prisma.invite.findUnique({ where: { tokenHash } });
  if (!invite || invite.usedAt || invite.expiresAt < new Date()) return fail(res, "Invalid or expired invite", 400);
  await prisma.$transaction([
    prisma.projectMember.upsert({
      where: { projectId_userId: { projectId: invite.projectId, userId: req.user!.id } },
      create: { projectId: invite.projectId, userId: req.user!.id, role: invite.role },
      update: { role: invite.role },
    }),
    prisma.invite.update({ where: { id: invite.id }, data: { usedAt: new Date() } }),
  ]);
  return ok(res, { accepted: true, projectId: invite.projectId });
}));
