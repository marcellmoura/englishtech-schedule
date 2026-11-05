import { Router } from "express";
import type { DatabaseSync } from "node:sqlite";
import { requireAuthentication, requireRole } from "./auth.ts";
import { LessonWriteError } from "./lessonWrites.ts";

type HistoryRow = {
  event_id: string;
  type: string;
  occurred_at: string;
  actor_id: string;
  actor_name: string;
  lesson_id: string;
  starts_at: string;
  student_name: string;
  teacher_name: string;
  absence_type: string | null;
  replacement_lesson_id: string | null;
  replacement_starts_at: string | null;
};

export function createHistoryRouter(database: DatabaseSync) {
  const router = Router();
  router.use(requireAuthentication(database), requireRole("admin"));
  router.get("/", (request, response) => {
    const { lessonId, studentId, teacherId, type, from, until, offset = "0" } = request.query;
    if (
      Object.keys(request.query).some(
        (key) =>
          !["lessonId", "offset", "studentId", "teacherId", "type", "from", "until"].includes(key),
      ) ||
      (lessonId !== undefined &&
        (typeof lessonId !== "string" || !lessonId.trim() || lessonId.length > 100)) ||
      typeof offset !== "string" ||
      !/^(0|[1-9]\d{0,6})$/.test(offset)
    ) {
      throw new LessonWriteError(400, "Filtro de histórico inválido.");
    }
    for (const id of [studentId, teacherId])
      if (id !== undefined && (typeof id !== "string" || !id.trim() || id.length > 100)) {
        throw new LessonWriteError(400, "Participante inválido.");
      }
    if (
      type !== undefined &&
      (typeof type !== "string" ||
        ![
          "student-absence",
          "teacher-cancellation",
          "lesson-completed",
          "student-absent",
          "replacement-scheduled",
        ].includes(type))
    ) {
      throw new LessonWriteError(400, "Tipo de ocorrência inválido.");
    }
    for (const date of [from, until])
      if (
        date !== undefined &&
        (typeof date !== "string" ||
          !Number.isFinite(Date.parse(date)) ||
          new Date(date).toISOString() !== date)
      ) {
        throw new LessonWriteError(400, "Período inválido.");
      }
    if (from && until && String(from) >= String(until)) {
      throw new LessonWriteError(400, "Período inválido.");
    }
    if (lessonId && !database.prepare("SELECT id FROM lessons WHERE id = ?").get(lessonId)) {
      throw new LessonWriteError(404, "Aula não encontrada.");
    }
    const rows = database
      .prepare(
        `SELECT * FROM (
      SELECT 'occurrence:' || o.id AS event_id, o.type, o.reported_at AS occurred_at,
        o.actor_id, a.name AS actor_name, o.lesson_id, o.starts_at,
        s.name AS student_name, t.name AS teacher_name, l.student_id, l.teacher_id, o.absence_type,
        NULL AS replacement_lesson_id, NULL AS replacement_starts_at
      FROM lesson_occurrences o JOIN lessons l ON l.id = o.lesson_id
        JOIN users a ON a.id = o.actor_id JOIN users s ON s.id = l.student_id JOIN users t ON t.id = l.teacher_id
      UNION ALL
      SELECT 'replacement:' || r.original_lesson_id, 'replacement-scheduled', r.scheduled_at,
        r.scheduled_by, a.name, r.original_lesson_id, l.starts_at,
        s.name, t.name, l.student_id, l.teacher_id, NULL, r.replacement_lesson_id, n.starts_at
      FROM lesson_replacements r JOIN lessons l ON l.id = r.original_lesson_id
        JOIN lessons n ON n.id = r.replacement_lesson_id JOIN users a ON a.id = r.scheduled_by
        JOIN users s ON s.id = l.student_id JOIN users t ON t.id = l.teacher_id
    ) WHERE (? IS NULL OR lesson_id = ? OR replacement_lesson_id = ?)
      AND (? IS NULL OR student_id = ?) AND (? IS NULL OR teacher_id = ?)
      AND (? IS NULL OR type = ?) AND (? IS NULL OR julianday(occurred_at) >= julianday(?))
      AND (? IS NULL OR julianday(occurred_at) < julianday(?))
    ORDER BY julianday(occurred_at) DESC, event_id DESC LIMIT 51 OFFSET ?`,
      )
      .all(
        lessonId ?? null,
        lessonId ?? null,
        lessonId ?? null,
        (studentId as string) ?? null,
        (studentId as string) ?? null,
        (teacherId as string) ?? null,
        (teacherId as string) ?? null,
        (type as string) ?? null,
        (type as string) ?? null,
        (from as string) ?? null,
        (from as string) ?? null,
        (until as string) ?? null,
        (until as string) ?? null,
        Number(offset),
      ) as HistoryRow[];
    const hasMore = rows.length > 50;
    response.json({
      events: rows.slice(0, 50).map((row) => ({
        id: row.event_id,
        type: row.type,
        occurredAt: new Date(row.occurred_at).toISOString(),
        actorId: row.actor_id,
        actorName: row.actor_name,
        lessonId: row.lesson_id,
        startsAt: new Date(row.starts_at).toISOString(),
        studentName: row.student_name,
        teacherName: row.teacher_name,
        ...(row.absence_type ? { absenceType: row.absence_type } : {}),
        ...(row.replacement_lesson_id
          ? {
              replacementLessonId: row.replacement_lesson_id,
              replacementStartsAt: new Date(row.replacement_starts_at!).toISOString(),
            }
          : {}),
      })),
      hasMore,
      nextOffset: hasMore ? Number(offset) + 50 : null,
    });
  });

  return router;
}
