import { createNotificationsRouter } from "./notifications.ts";
import express from "express";
import type { ErrorRequestHandler } from "express";
import type { DatabaseSync } from "node:sqlite";

import { createUsersRouter, UserWriteError } from "./users.ts";
import { createAuthRouter } from "./auth.ts";
import { LessonWriteError } from "./lessonWrites.ts";
import { createHistoryRouter } from "./history.ts";
import { createLessonsRouter } from "./lessons.ts";

export function createApp(database: DatabaseSync) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "100kb" }));

  app.get("/health", (_request, response) => {
    database.prepare("SELECT 1").get();
    response.json({ status: "ok", database: "connected" });
  });

  app.use("/auth", createAuthRouter(database));
  app.use("/lessons", createLessonsRouter(database));
  app.use("/history", createHistoryRouter(database));
  app.use("/notifications", createNotificationsRouter(database));

  app.use("/users", createUsersRouter(database));

  app.use((_request, response) => {
    response.status(404).json({ message: "Rota não encontrada." });
  });

  const handleError: ErrorRequestHandler = (error, _request, response, _next) => {
    if (error instanceof LessonWriteError || error instanceof UserWriteError) {
      response.status(error.status).json({ message: error.message });

      return;
    }
    if (error?.type === "entity.parse.failed") {
      response.status(400).json({ message: "JSON inválido." });

      return;
    }

    if (error?.type === "entity.too.large") {
      response.status(413).json({ message: "Corpo da requisição muito grande." });

      return;
    }

    console.error("Falha interna na API:", error);
    response.status(500).json({ message: "Não foi possível concluir a requisição." });
  };
  app.use(handleError);

  return app;
}
