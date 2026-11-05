import { Router } from "express";
import type { DatabaseSync } from "node:sqlite";
import {
  cancelLessonByAdmin,
  createLesson,
  updateLesson,
  reportStudentAbsence,
  cancelLessonByTeacher,
  registerLessonResult,
  scheduleReplacement,
} from "./lessonWrites.ts";
import { requireAuthentication, requireRole } from "./auth.ts";
import type { PublicUser } from "./auth.ts";

type LessonRow = {
  id: string;
  student_id: string;
  student_name: string;
  teacher_id: string;
  teacher_name: string;
  title: string;
  starts_at: string;
  ends_at: string;
  status: string;
  absence_type: string | null;
  replacement_lesson_id: string | null;
  original_lesson_id: string | null;
};

const lessonSelect = `SELECT l.id, l.student_id, s.name AS student_name,
  l.teacher_id, t.name AS teacher_name, l.title, l.starts_at, l.ends_at, l.status, l.absence_type, r.replacement_lesson_id, o.original_lesson_id
  FROM lessons l JOIN users s ON s.id = l.student_id JOIN users t ON t.id = l.teacher_id
  LEFT JOIN lesson_replacements r ON r.original_lesson_id = l.id
  LEFT JOIN lesson_replacements o ON o.replacement_lesson_id = l.id`;

function serializeLesson(lesson: LessonRow) {
  return {
    id: lesson.id,
    studentId: lesson.student_id,
    studentName: lesson.student_name,
    teacherId: lesson.teacher_id,
    teacherName: lesson.teacher_name,
    title: lesson.title,
    startsAt: new Date(lesson.starts_at).toISOString(),
    endsAt: new Date(lesson.ends_at).toISOString(),
    status: lesson.status,
    ...(lesson.replacement_lesson_id ? { replacementLessonId: lesson.replacement_lesson_id } : {}),
    ...(lesson.original_lesson_id ? { replacesLessonId: lesson.original_lesson_id } : {}),
    ...(lesson.absence_type ? { absenceType: lesson.absence_type } : {}),
  };
}

function findLesson(database: DatabaseSync, id: string) {
  return serializeLesson(database.prepare(`${lessonSelect} WHERE l.id = ?`).get(id) as LessonRow);
}

export function createLessonsRouter(database: DatabaseSync) {
  const router = Router();
  router.use(requireAuthentication(database));
  router.get("/", (_request, response) => {
    const user = response.locals.auth.user as PublicUser;
    const filter =
      user.role === "student"
        ? "WHERE l.student_id = ?"
        : user.role === "teacher"
          ? "WHERE l.teacher_id = ?"
          : "";
    const statement = database.prepare(
      `${lessonSelect} ${filter} ORDER BY julianday(l.starts_at), l.id`,
    );
    const lessons = (filter ? statement.all(user.id) : statement.all()) as LessonRow[];
    response.json({ lessons: lessons.map(serializeLesson) });
  });
  router.post("/", requireRole("admin"), (request, response) => {
    const id = createLesson(database, request.body, (response.locals.auth.user as PublicUser).id);
    response.status(201).json({ lesson: findLesson(database, id) });
  });
  router.put("/:id", requireRole("admin"), (request, response) => {
    const id = updateLesson(
      database,
      String(request.params.id),
      request.body,
      (response.locals.auth.user as PublicUser).id,
    );
    response.json({ lesson: findLesson(database, id) });
  });
  router.post("/:id/absence", requireRole("student"), (request, response) => {
    const user = response.locals.auth.user as PublicUser;
    const id = reportStudentAbsence(database, String(request.params.id), user.id, request.body);
    response.json({ lesson: findLesson(database, id) });
  });
  router.post("/:id/cancel", requireRole("teacher"), (request, response) => {
    const user = response.locals.auth.user as PublicUser;
    const id = cancelLessonByTeacher(database, String(request.params.id), user.id, request.body);
    response.json({ lesson: findLesson(database, id) });
  });
  router.post("/:id/admin-cancel", requireRole("admin"), (request, response) => {
    const user = response.locals.auth.user as PublicUser;
    const id = cancelLessonByAdmin(database, String(request.params.id), user.id, request.body);
    response.json({ lesson: findLesson(database, id) });
  });
  router.post("/:id/result", requireRole("teacher"), (request, response) => {
    const user = response.locals.auth.user as PublicUser;
    const id = registerLessonResult(database, String(request.params.id), user.id, request.body);
    response.json({ lesson: findLesson(database, id) });
  });
  router.post("/:id/replacement", requireRole("admin"), (request, response) => {
    const user = response.locals.auth.user as PublicUser;
    const originalId = String(request.params.id);
    const id = scheduleReplacement(database, originalId, user.id, request.body);
    response
      .status(201)
      .json({ lesson: findLesson(database, id), originalLesson: findLesson(database, originalId) });
  });

  return router;
}
