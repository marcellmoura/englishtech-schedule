import { notifyLesson } from "./notifications.ts";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export class LessonWriteError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function readInput(body: unknown, allowed: string[]) {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !allowed.includes(key))
  ) {
    throw new LessonWriteError(400, "Dados da aula inválidos.");
  }

  return body as Record<string, unknown>;
}

function readStart(value: unknown) {
  if (typeof value !== "string") {
    throw new LessonWriteError(400, "Informe uma data e um horário válidos.");
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) {
    throw new LessonWriteError(400, "Informe uma data e um horário válidos em ISO UTC.");
  }
  if (date.getTime() <= Date.now()) {
    throw new LessonWriteError(400, "A aula deve ocorrer em uma data futura.");
  }

  return date;
}

function validateParticipants(database: DatabaseSync, studentId: unknown, teacherId: unknown) {
  if (
    typeof studentId !== "string" ||
    typeof teacherId !== "string" ||
    !studentId ||
    !teacherId ||
    studentId.length > 100 ||
    teacherId.length > 100
  ) {
    throw new LessonWriteError(400, "Selecione aluno e professor válidos.");
  }
  const student = database
    .prepare("SELECT id FROM users WHERE id = ? AND role = 'student' AND active = 1")
    .get(studentId);
  const teacher = database
    .prepare("SELECT id FROM users WHERE id = ? AND role = 'teacher' AND active = 1")
    .get(teacherId);
  if (!student || !teacher) {
    throw new LessonWriteError(400, "Selecione um aluno e um professor ativos.");
  }

  return { studentId, teacherId };
}

function validateConflict(
  database: DatabaseSync,
  studentId: string,
  teacherId: string,
  startsAt: string,
  endsAt: string,
  ignoredId = "",
) {
  const conflict = database
    .prepare(
      `
    SELECT id FROM lessons WHERE id <> ? AND (student_id = ? OR teacher_id = ?)
      AND julianday(starts_at) < julianday(?) AND julianday(ends_at) > julianday(?) LIMIT 1
  `,
    )
    .get(ignoredId, studentId, teacherId, endsAt, startsAt);
  if (conflict) {
    throw new LessonWriteError(409, "O aluno ou o professor já possui uma aula nesse intervalo.");
  }
}

function validateAdministrator(database: DatabaseSync, id: string) {
  if (!database.prepare("SELECT id FROM users WHERE id=? AND role='admin' AND active=1").get(id)) {
    throw new LessonWriteError(403, "Somente um administrador ativo pode gerenciar aulas.");
  }
}

export function createLesson(database: DatabaseSync, body: unknown, adminId: string) {
  const input = readInput(body, ["studentId", "teacherId", "startsAt"]);
  const start = readStart(input.startsAt);
  const startsAt = start.toISOString();
  const endsAt = new Date(start.getTime() + 60 * 60 * 1000).toISOString();
  database.exec("BEGIN IMMEDIATE");
  try {
    validateAdministrator(database, adminId);
    const { studentId, teacherId } = validateParticipants(
      database,
      input.studentId,
      input.teacherId,
    );
    validateConflict(database, studentId, teacherId, startsAt, endsAt);
    const id = randomUUID();
    database
      .prepare(
        `INSERT INTO lessons (id, student_id, teacher_id, title, starts_at, ends_at)
      VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(id, studentId, teacherId, "Aula individual de inglês", startsAt, endsAt);
    notifyLesson(
      database,
      id,
      adminId,
      "created",
      "Nova aula agendada",
      "Aula cadastrada pela administração.",
    );
    database.exec("COMMIT");

    return id;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function updateLesson(database: DatabaseSync, id: string, body: unknown, adminId: string) {
  const input = readInput(body, ["startsAt"]);
  const start = readStart(input.startsAt);
  database.exec("BEGIN IMMEDIATE");
  try {
    validateAdministrator(database, adminId);
    const lesson = database
      .prepare(
        "SELECT student_id, teacher_id, starts_at, ends_at, status FROM lessons WHERE id = ?",
      )
      .get(id) as
      | {
          student_id: string;
          teacher_id: string;
          starts_at: string;
          ends_at: string;
          status: string;
        }
      | undefined;
    if (!lesson) {
      throw new LessonWriteError(404, "Aula não encontrada.");
    }
    if (lesson.status !== "scheduled") {
      throw new LessonWriteError(
        409,
        "Aulas com ocorrência registrada não podem ser editadas nesta versão.",
      );
    }
    validateParticipants(database, lesson.student_id, lesson.teacher_id);
    const duration = new Date(lesson.ends_at).getTime() - new Date(lesson.starts_at).getTime();
    const startsAt = start.toISOString();
    const endsAt = new Date(start.getTime() + duration).toISOString();
    validateConflict(database, lesson.student_id, lesson.teacher_id, startsAt, endsAt, id);
    if (
      Date.parse(lesson.starts_at) !== start.getTime() ||
      Date.parse(lesson.ends_at) !== Date.parse(endsAt)
    ) {
      database
        .prepare("UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?")
        .run(startsAt, endsAt, id);
      notifyLesson(
        database,
        id,
        adminId,
        `updated:${randomUUID()}`,
        "Horário da aula alterado",
        "A administração alterou a data ou o horário da aula.",
        Date.now(),
        { startsAt: lesson.starts_at, endsAt: lesson.ends_at },
      );
    }
    database.exec("COMMIT");

    return id;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

type CancellationReason = "student-absence" | "teacher-cancellation";

function recordCancellation(
  database: DatabaseSync,
  id: string,
  actorId: string,
  reason: CancellationReason,
  administrative: boolean,
  clock: () => number,
) {
  database.exec("BEGIN IMMEDIATE");
  try {
    if (
      administrative &&
      !database
        .prepare("SELECT id FROM users WHERE id=? AND role='admin' AND active=1")
        .get(actorId)
    ) {
      throw new LessonWriteError(
        403,
        "Somente um administrador ativo pode registrar este cancelamento.",
      );
    }
    const lesson = database
      .prepare("SELECT student_id,teacher_id,starts_at,status FROM lessons WHERE id=?")
      .get(id) as
      | {
          student_id: string;
          teacher_id: string;
          starts_at: string;
          status: string;
        }
      | undefined;
    const participant = reason === "student-absence" ? lesson?.student_id : lesson?.teacher_id;
    if (!lesson || (!administrative && participant !== actorId)) {
      throw new LessonWriteError(
        404,
        administrative ? "Aula não encontrada." : "Aula não encontrada nesta agenda.",
      );
    }
    if (lesson.status !== "scheduled") {
      throw new LessonWriteError(
        409,
        "Esta aula já possui uma ocorrência registrada. Atualize a agenda.",
      );
    }
    const now = clock();
    const remaining = Date.parse(lesson.starts_at) - now;
    if (remaining <= 0) {
      throw new LessonWriteError(
        409,
        reason === "student-absence"
          ? "A ausência só pode ser informada antes do início da aula."
          : "O cancelamento só pode ser informado antes do início da aula.",
      );
    }
    const absenceType =
      reason === "student-absence"
        ? remaining >= 24 * 60 * 60 * 1000
          ? "replacement"
          : "counted"
        : null;
    const status = reason === "student-absence" ? "absence-reported" : "cancelled-by-teacher";
    database
      .prepare("UPDATE lessons SET status=?,absence_type=? WHERE id=?")
      .run(status, absenceType, id);
    database
      .prepare(
        `INSERT INTO lesson_occurrences(id,lesson_id,actor_id,type,absence_type,reported_at,starts_at)
      VALUES(?,?,?,?,?,?,?)`,
      )
      .run(
        randomUUID(),
        id,
        actorId,
        reason,
        absenceType,
        new Date(now).toISOString(),
        lesson.starts_at,
      );
    const title =
      reason === "student-absence" ? "Ausência informada" : "Aula cancelada pelo professor";
    const detail =
      reason === "teacher-cancellation"
        ? "Reposição pendente de agendamento."
        : absenceType === "replacement"
          ? "Ausência com direito à reposição."
          : "Ausência com menos de 24 horas; aula contabilizada.";
    notifyLesson(
      database,
      id,
      actorId,
      reason === "student-absence" ? "absence" : "cancel",
      administrative ? `${title} — registro administrativo` : title,
      `${administrative ? "Ocorrência registrada pela administração. " : ""}${detail}`,
      now,
    );
    database.exec("COMMIT");

    return id;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function reportStudentAbsence(
  database: DatabaseSync,
  id: string,
  studentId: string,
  body: unknown,
  clock: () => number = Date.now,
) {
  readInput(body, []);

  return recordCancellation(database, id, studentId, "student-absence", false, clock);
}

export function cancelLessonByTeacher(
  database: DatabaseSync,
  id: string,
  teacherId: string,
  body: unknown,
  clock: () => number = Date.now,
) {
  readInput(body, []);

  return recordCancellation(database, id, teacherId, "teacher-cancellation", false, clock);
}

export function cancelLessonByAdmin(
  database: DatabaseSync,
  id: string,
  adminId: string,
  body: unknown,
  clock: () => number = Date.now,
) {
  const input = readInput(body, ["reason"]);
  if (input.reason !== "teacher-cancellation" && input.reason !== "student-absence") {
    throw new LessonWriteError(
      400,
      "Escolha cancelamento pelo professor ou ausência informada pelo aluno.",
    );
  }

  return recordCancellation(database, id, adminId, input.reason, true, clock);
}

export function registerLessonResult(
  database: DatabaseSync,
  id: string,
  teacherId: string,
  body: unknown,
  clock: () => number = Date.now,
) {
  const input = readInput(body, ["status"]);
  if (input.status !== "completed" && input.status !== "student-absent") {
    throw new LessonWriteError(400, "Selecione aula realizada ou aluno ausente.");
  }
  database.exec("BEGIN IMMEDIATE");
  try {
    const lesson = database
      .prepare("SELECT teacher_id, starts_at, ends_at, status FROM lessons WHERE id = ?")
      .get(id) as
      | {
          teacher_id: string;
          starts_at: string;
          ends_at: string;
          status: string;
        }
      | undefined;
    if (!lesson || lesson.teacher_id !== teacherId) {
      throw new LessonWriteError(404, "Aula não encontrada nesta agenda.");
    }
    if (lesson.status !== "scheduled") {
      throw new LessonWriteError(
        409,
        "Esta aula já possui uma ocorrência registrada. Atualize a agenda.",
      );
    }
    const now = clock();
    if (Date.parse(lesson.ends_at) > now) {
      throw new LessonWriteError(409, "O resultado só pode ser registrado após o término da aula.");
    }
    database
      .prepare("UPDATE lessons SET status = ?, absence_type = NULL WHERE id = ?")
      .run(input.status, id);
    database
      .prepare(
        `INSERT INTO lesson_occurrences
      (id, lesson_id, actor_id, type, absence_type, reported_at, starts_at)
      VALUES (?, ?, ?, ?, NULL, ?, ?)`,
      )
      .run(
        randomUUID(),
        id,
        teacherId,
        input.status === "completed" ? "lesson-completed" : "student-absent",
        new Date(now).toISOString(),
        lesson.starts_at,
      );
    notifyLesson(
      database,
      id,
      teacherId,
      "result",
      input.status === "completed" ? "Aula realizada" : "Aluno ausente",
      "Resultado registrado; aula contabilizada.",
      now,
    );
    database.exec("COMMIT");

    return id;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function scheduleReplacement(
  database: DatabaseSync,
  originalId: string,
  adminId: string,
  body: unknown,
) {
  const input = readInput(body, ["startsAt"]);
  const start = readStart(input.startsAt);
  database.exec("BEGIN IMMEDIATE");
  try {
    const original = database.prepare("SELECT * FROM lessons WHERE id = ?").get(originalId) as
      | {
          student_id: string;
          teacher_id: string;
          starts_at: string;
          ends_at: string;
          status: string;
          absence_type: string | null;
        }
      | undefined;
    if (!original) {
      throw new LessonWriteError(404, "Aula original não encontrada.");
    }
    if (
      !(
        original.status === "cancelled-by-teacher" ||
        (original.status === "absence-reported" && original.absence_type === "replacement")
      )
    ) {
      throw new LessonWriteError(409, "Esta aula não possui direito à reposição.");
    }
    if (
      database
        .prepare("SELECT original_lesson_id FROM lesson_replacements WHERE original_lesson_id = ?")
        .get(originalId)
    ) {
      throw new LessonWriteError(409, "A reposição desta aula já foi agendada. Atualize a agenda.");
    }
    validateParticipants(database, original.student_id, original.teacher_id);
    const startsAt = start.toISOString();
    const duration = Date.parse(original.ends_at) - Date.parse(original.starts_at);
    const endsAt = new Date(start.getTime() + duration).toISOString();
    validateConflict(database, original.student_id, original.teacher_id, startsAt, endsAt);
    const id = randomUUID();
    database
      .prepare(
        `INSERT INTO lessons (id, student_id, teacher_id, title, starts_at, ends_at)
      VALUES (?, ?, ?, 'Reposição de aula', ?, ?)`,
      )
      .run(id, original.student_id, original.teacher_id, startsAt, endsAt);
    database
      .prepare(
        `INSERT INTO lesson_replacements
      (original_lesson_id, replacement_lesson_id, scheduled_by, scheduled_at) VALUES (?, ?, ?, ?)`,
      )
      .run(originalId, id, adminId, new Date().toISOString());
    notifyLesson(
      database,
      id,
      adminId,
      "replacement",
      "Reposição agendada",
      "O administrativo agendou uma reposição vinculada à aula original.",
    );
    database.exec("COMMIT");

    return id;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}
