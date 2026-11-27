import express from "express";
import cors from "cors";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import path from "path";
import fs from "fs";
import swaggerUi from "swagger-ui-express";
import { env } from "./lib/env.js";
import { logger } from "./lib/logger.js";
import { errorHandler } from "./middleware/error.js";
import { authRouter } from "./routes/auth.js";
import { projectsRouter } from "./routes/projects.js";
import { boardsRouter } from "./routes/boards.js";
import { columnsRouter } from "./routes/columns.js";
import { tasksRouter } from "./routes/tasks.js";
import { eventsRouter } from "./routes/events.js";
import { notificationsRouter } from "./routes/notifications.js";
import { openapiSpec } from "./lib/openapi.js";

fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });

const app = express();
app.use(helmet());
const corsOrigins = env.CORS_ORIGIN.split(",").map(s => s.trim()).filter(Boolean);
app.use(cors({ origin: corsOrigins.length === 1 ? corsOrigins[0] : corsOrigins, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(pinoHttp({ logger }));
app.use("/uploads", express.static(path.resolve(env.UPLOAD_DIR)));

app.get("/health", (_req, res) => res.json({ ok: true }));
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openapiSpec));

app.use("/auth", authRouter);
app.use("/projects", projectsRouter);
app.use("/boards", boardsRouter);
app.use("/columns", columnsRouter);
app.use("/tasks", tasksRouter);
app.use("/events", eventsRouter);
app.use("/notifications", notificationsRouter);

app.use(errorHandler);

app.listen(env.PORT, "0.0.0.0", () => {
  logger.info({ port: env.PORT }, "KanbanFlow backend started");
});

export default app;
