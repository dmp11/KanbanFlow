import { Router } from "express";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { prisma } from "../lib/prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { ok, fail } from "../lib/http.js";
import { hashPassword, verifyPassword, signAccessToken, signRefreshToken, verifyRefreshToken, hashToken, randomToken } from "../lib/auth.js";
import { env } from "../lib/env.js";
import { logger } from "../lib/logger.js";
import { requireAuth } from "../middleware/auth.js";

export const authRouter = Router();
const limiter = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: true, legacyHeaders: false });
authRouter.use(limiter);

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
});

function ttlMs(ttl: string) {
  const m = /^(\d+)([smhd])$/.exec(ttl);
  if (!m) return 15 * 60 * 1000;
  const n = Number(m[1]);
  const unit = m[2];
  const mult = unit === "s" ? 1000 : unit === "m" ? 60000 : unit === "h" ? 3600000 : 86400000;
  return n * mult;
}

async function issueTokens(userId: string) {
  const accessToken = signAccessToken(userId);
  const refreshToken = signRefreshToken(userId);
  await prisma.refreshToken.create({
    data: {
      tokenHash: hashToken(refreshToken),
      userId,
      expiresAt: new Date(Date.now() + ttlMs(env.REFRESH_TOKEN_TTL)),
    },
  });
  return { accessToken, refreshToken };
}

authRouter.post("/register", asyncHandler(async (req, res) => {
  const body = registerSchema.parse(req.body);
  const exists = await prisma.user.findUnique({ where: { email: body.email } });
  if (exists) return fail(res, "Email already registered", 409);
  const user = await prisma.user.create({
    data: { email: body.email, password: await hashPassword(body.password), name: body.name },
    select: { id: true, email: true, name: true },
  });
  const tokens = await issueTokens(user.id);
  return ok(res, { user, ...tokens }, 201);
}));

authRouter.post("/login", asyncHandler(async (req, res) => {
  const body = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user || !(await verifyPassword(body.password, user.password))) return fail(res, "Invalid credentials", 401);
  const tokens = await issueTokens(user.id);
  return ok(res, { user: { id: user.id, email: user.email, name: user.name }, ...tokens });
}));

authRouter.post("/refresh", asyncHandler(async (req, res) => {
  const { refreshToken } = z.object({ refreshToken: z.string().min(1) }).parse(req.body);
  let payload;
  try { payload = verifyRefreshToken(refreshToken); } catch { return fail(res, "Invalid refresh token", 401); }
  const tokenHash = hashToken(refreshToken);
  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });
  if (!stored || stored.revokedAt || stored.expiresAt < new Date() || stored.userId !== payload.userId) {
    return fail(res, "Invalid refresh token", 401);
  }
  await prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
  const tokens = await issueTokens(payload.userId);
  return ok(res, tokens);
}));

authRouter.post("/logout", requireAuth, asyncHandler(async (req, res) => {
  const { refreshToken } = z.object({ refreshToken: z.string().min(1) }).parse(req.body);
  const tokenHash = hashToken(refreshToken);
  await prisma.refreshToken.updateMany({ where: { tokenHash, userId: req.user!.id, revokedAt: null }, data: { revokedAt: new Date() } });
  return ok(res, { loggedOut: true });
}));

authRouter.post("/password-reset/request", asyncHandler(async (req, res) => {
  const { email } = z.object({ email: z.string().email() }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { email } });
  if (user) {
    const token = randomToken();
    await prisma.passwordReset.create({
      data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 30 * 60 * 1000) },
    });
    const link = `${env.CORS_ORIGIN}/reset-password?token=${token}`;
    logger.info({ email, link }, "Password reset link (MVP: logged instead of email)");
  }
  return ok(res, { requested: true });
}));

authRouter.post("/password-reset/confirm", asyncHandler(async (req, res) => {
  const { token, password } = z.object({ token: z.string().min(1), password: z.string().min(8) }).parse(req.body);
  const tokenHash = hashToken(token);
  const reset = await prisma.passwordReset.findUnique({ where: { tokenHash } });
  if (!reset || reset.usedAt || reset.expiresAt < new Date()) return fail(res, "Invalid or expired token", 400);
  await prisma.$transaction([
    prisma.user.update({ where: { id: reset.userId }, data: { password: await hashPassword(password) } }),
    prisma.passwordReset.update({ where: { id: reset.id }, data: { usedAt: new Date() } }),
    prisma.refreshToken.updateMany({ where: { userId: reset.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  return ok(res, { reset: true });
}));
