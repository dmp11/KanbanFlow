import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { logger } from "../lib/logger.js";
import { fail } from "../lib/http.js";

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return fail(res, "Validation error", 400, err.flatten());
  }
  logger.error({ err }, "Unhandled error");
  return fail(res, "Internal server error", 500);
}
