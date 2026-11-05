import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { Router } from "express";
import { requireAuthentication } from "./auth.ts";

export function notifyLesson(
  database: DatabaseSync,
  lessonId: string,
  actorId: string,
  kind: string,
  title: string,
  detail: string,
  now = Date.now(),
  previousSchedule?: { startsAt: string; endsAt: string },
) {
  const lesson = database
    .prepare(
      `SELECT l.student_id,l.teacher_id,l.starts_at,l.ends_at,s.name student_name,t.name teacher_name
    FROM lessons l JOIN users s ON s.id=l.student_id JOIN users t ON t.id=l.teacher_id WHERE l.id=?`,
    )
    .get(lessonId)!;
  const recipients = database
    .prepare("SELECT id FROM users WHERE active=1 AND id<>? AND (id=? OR id=? OR role='admin')")
    .all(actorId, lesson.student_id!, lesson.teacher_id!);
  const message = `${lesson.student_name} · ${lesson.teacher_name}. ${detail}`;
  for (const recipient of recipients) {
    database
      .prepare(
        `INSERT INTO notifications
    (id,recipient_id,lesson_id,event_key,title,message,lesson_starts_at,created_at,lesson_ends_at,previous_starts_at,previous_ends_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        randomUUID(),
        recipient.id!,
        lessonId,
        `${kind}:${lessonId}`,
        title,
        message,
        lesson.starts_at!,
        new Date(now).toISOString(),
        lesson.ends_at!,
        previousSchedule?.startsAt ?? null,
        previousSchedule?.endsAt ?? null,
      );
  }
}

export function createNotificationsRouter(database: DatabaseSync) {
  const router = Router();
  router.use(requireAuthentication(database));
  router.get("/", (req, res) => {
    const offset = req.query.offset ?? "0";
    if (
      Object.keys(req.query).some((k) => k !== "offset") ||
      typeof offset !== "string" ||
      !/^(0|[1-9]\d{0,6})$/.test(offset)
    ) {
      res.status(400).json({ message: "Página de avisos inválida." });

      return;
    }
    const userId = res.locals.auth.user.id;
    const rows = database
      .prepare(
        "SELECT * FROM notifications WHERE recipient_id=? ORDER BY julianday(created_at) DESC,id DESC LIMIT 51 OFFSET ?",
      )
      .all(userId, Number(offset));
    res.json({
      notifications: rows.slice(0, 50).map((row) => ({
        id: row.id,
        lessonId: row.lesson_id,
        title: row.title,
        message: row.message,
        startsAt: row.lesson_starts_at,
        ...(row.lesson_ends_at ? { endsAt: row.lesson_ends_at } : {}),
        ...(row.previous_starts_at
          ? { previousStartsAt: row.previous_starts_at, previousEndsAt: row.previous_ends_at }
          : {}),
        createdAt: row.created_at,
        readAt: row.read_at,
      })),
      nextOffset: rows.length > 50 ? Number(offset) + 50 : null,
      unreadCount: database
        .prepare(
          "SELECT count(*) total FROM notifications WHERE recipient_id=? AND read_at IS NULL",
        )
        .get(userId)!.total,
    });
  });
  router.post("/:id/read", (req, res) => {
    if (
      req.body !== undefined &&
      (!req.body ||
        typeof req.body !== "object" ||
        Array.isArray(req.body) ||
        Object.keys(req.body).length)
    ) {
      res.status(400).json({ message: "Dados de leitura inválidos." });

      return;
    }
    const row = database
      .prepare("SELECT id FROM notifications WHERE id=? AND recipient_id=?")
      .get(String(req.params.id), res.locals.auth.user.id);
    if (!row) {
      res.status(404).json({ message: "Aviso não encontrado." });

      return;
    }
    database
      .prepare("UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE id=? AND recipient_id=?")
      .run(new Date().toISOString(), String(req.params.id), res.locals.auth.user.id);
    res.json({
      id: req.params.id,
      readAt: database
        .prepare("SELECT read_at FROM notifications WHERE id=?")
        .get(String(req.params.id))!.read_at,
    });
  });

  return router;
}
