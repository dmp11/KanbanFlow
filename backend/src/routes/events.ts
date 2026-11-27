import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/asyncHandler.js";
import { fail } from "../lib/http.js";
import { requireAuth } from "../middleware/auth.js";
import { requireProjectRole } from "../lib/permissions.js";
import { addSseClient } from "../services/sse.js";

export const eventsRouter = Router();
eventsRouter.use(requireAuth);

eventsRouter.get("/stream", asyncHandler(async (req, res) => {
  const { projectId } = z.object({ projectId: z.string().uuid() }).parse(req.query);
  const perm = await requireProjectRole(projectId, req.user!.id, ["admin", "editor", "viewer"]);
  if (!perm.ok) return fail(res, perm.error, perm.status);

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ projectId })}\n\n`);
  addSseClient(projectId, res);
  const keep = setInterval(() => res.write(": keepalive\n\n"), 25000);
  req.on("close", () => clearInterval(keep));
}));
