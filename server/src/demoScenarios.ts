import type { DatabaseSync } from "node:sqlite";
import { hashPassword } from "./passwords.ts";

export const scenarioUsers = [
  { id: "demo-student-bia", name: "Bia", email: "bia@englishtech.com", role: "student" },
  { id: "demo-student-lucas", name: "Lucas", email: "lucas@englishtech.com", role: "student" },
  {
    id: "demo-student-carolina",
    name: "Carolina",
    email: "carolina@englishtech.com",
    role: "student",
  },
  { id: "demo-student-rafael", name: "Rafael", email: "rafael@englishtech.com", role: "student" },
  { id: "demo-student-joao", name: "João", email: "joao@englishtech.com", role: "student" },
  { id: "demo-student-sofia", name: "Sofia", email: "sofia@englishtech.com", role: "student" },
  { id: "demo-teacher-clara", name: "Clara", email: "clara@englishtech.com", role: "teacher" },
  { id: "demo-teacher-bruno", name: "Bruno", email: "bruno@englishtech.com", role: "teacher" },
  { id: "demo-teacher-helena", name: "Helena", email: "helena@englishtech.com", role: "teacher" },
  { id: "demo-admin-juliana", name: "Juliana", email: "juliana@englishtech.com", role: "admin" },
] as const;

type LessonRow = {
  id: string;
  student_id: string;
  teacher_id: string;
  starts_at: string;
  ends_at: string;
  status: string;
  absence_type: string | null;
};

export async function seedDemoScenarios(database: DatabaseSync, referenceDate = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/Fortaleza",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(referenceDate);
  const part = (name: string) => Number(parts.find((p) => p.type === name)!.value);
  const midnight = Date.UTC(part("year"), part("month") - 1, part("day"));
  const dateAt = (days: number, hour: number) =>
    new Date(midnight + days * 86400000 + (hour + 3) * 3600000);
  const prepared = [];
  for (const user of scenarioUsers) {
    const existing = database
      .prepare("SELECT id FROM users WHERE id = ? OR email = ?")
      .get(user.id, user.email);
    prepared.push({ ...user, hash: existing ? null : await hashPassword("123456") });
  }
  const inserted = { users: 0, lessons: 0, occurrences: 0, replacements: 0 };
  database.exec("BEGIN IMMEDIATE");
  try {
    for (const user of prepared) {
      const existing = database
        .prepare("SELECT id, email, role FROM users WHERE id = ? OR email = ?")
        .get(user.id, user.email);
      if (existing) {
        if (
          existing.id !== user.id ||
          existing.email !== user.email ||
          existing.role !== user.role
        ) {
          throw new Error(
            `Usuário de demonstração conflitante: ${user.email}. Nenhum dado foi substituído.`,
          );
        }
        continue;
      }
      if (!user.hash) {
        throw new Error("A base de usuários mudou durante a preparação. Execute novamente.");
      }
      database
        .prepare("INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)")
        .run(user.id, user.name, user.email, user.hash, user.role);
      inserted.users++;
    }
    for (const id of ["demo-teacher", "demo-admin", ...scenarioUsers.map((u) => u.id)]) {
      if (!database.prepare("SELECT id FROM users WHERE id = ?").get(id)) {
        throw new Error("Execute seed:demo antes de seed:scenarios.");
      }
    }

    function addLesson(
      id: string,
      student: string,
      teacher: string,
      days: number,
      hour: number,
      status = "scheduled",
      absenceType: string | null = null,
    ) {
      const existing = database.prepare("SELECT * FROM lessons WHERE id = ?").get(id) as
        | LessonRow
        | undefined;
      if (existing) {
        return { row: existing, created: false };
      }
      const candidates = Array.from({ length: 15 }, (_, i) => 7 + ((hour - 7 + i) % 15));
      let startsAt = "";
      let endsAt = "";
      for (const candidate of candidates) {
        startsAt = dateAt(days, candidate).toISOString();
        endsAt = new Date(Date.parse(startsAt) + 3600000).toISOString();
        const conflict = database
          .prepare(
            `SELECT id FROM lessons WHERE (student_id = ? OR teacher_id = ?)
          AND julianday(starts_at) < julianday(?) AND julianday(ends_at) > julianday(?) LIMIT 1`,
          )
          .get(student, teacher, endsAt, startsAt);
        if (!conflict) {
          break;
        }
        startsAt = "";
      }
      if (!startsAt) {
        throw new Error(`Não há horário livre para o cenário ${id}.`);
      }
      database
        .prepare(
          `INSERT INTO lessons (id, student_id, teacher_id, title, starts_at, ends_at, status, absence_type)
        VALUES (?, ?, ?, 'Aula de demonstração', ?, ?, ?, ?)`,
        )
        .run(id, student, teacher, startsAt, endsAt, status, absenceType);
      inserted.lessons++;

      return {
        created: true,
        row: {
          id,
          student_id: student,
          teacher_id: teacher,
          starts_at: startsAt,
          ends_at: endsAt,
          status,
          absence_type: absenceType,
        },
      };
    }

    function addOccurrence(row: LessonRow) {
      const type =
        row.status === "completed"
          ? "lesson-completed"
          : row.status === "absence-reported"
            ? "student-absence"
            : row.status === "cancelled-by-teacher"
              ? "teacher-cancellation"
              : "student-absent";
      const actor = row.status === "absence-reported" ? row.student_id : row.teacher_id;
      const when =
        row.status === "absence-reported"
          ? Date.parse(row.starts_at) - (row.absence_type === "replacement" ? 48 : 6) * 3600000
          : row.status === "cancelled-by-teacher"
            ? Date.parse(row.starts_at) - 3 * 3600000
            : Date.parse(row.ends_at) + 20 * 60000;
      database
        .prepare("INSERT INTO lesson_occurrences VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(
          `scenario-event-${row.id}`,
          row.id,
          actor,
          type,
          row.absence_type,
          new Date(when).toISOString(),
          row.starts_at,
        );
      inserted.occurrences++;
    }

    const students = scenarioUsers.filter((u) => u.role === "student");
    const teachers = [
      "demo-teacher-clara",
      "demo-teacher-bruno",
      "demo-teacher-helena",
      "demo-teacher",
      "demo-teacher-clara",
      "demo-teacher-bruno",
    ];
    const allTeachers = [
      "demo-teacher",
      "demo-teacher-clara",
      "demo-teacher-bruno",
      "demo-teacher-helena",
    ];
    for (const [index, student] of students.entries()) {
      const teacher = teachers[index]!;
      const hour = 8 + index * 2;
      const prefix = `scenario-${student.id}`;
      const scenarios = [
        ["past-open", -14, "scheduled", null],
        ["completed", -12, "completed", null],
        ["no-show", -10, "student-absent", null],
        ["absence-right", -8, "absence-reported", "replacement"],
        ["absence-counted", -6, "absence-reported", "counted"],
        ["cancelled", -4, "cancelled-by-teacher", null],
        ["today", 0, "scheduled", null],
        ["tomorrow", 1, "scheduled", null],
        ["next-week", 7, "scheduled", null],
        ["later", 14, "scheduled", null],
      ] as const;
      for (const [name, days, status, absenceType] of scenarios) {
        const result = addLesson(
          `${prefix}-${name}`,
          student.id,
          name === "next-week" ? allTeachers[(index + 1) % 4]! : teacher,
          days,
          hour,
          status,
          absenceType,
        );
        if (result.created && status !== "scheduled") {
          addOccurrence(result.row);
        }
        if (result.created && name === "absence-right" && index % 2 === 0) {
          const replacement = addLesson(`${prefix}-replacement`, student.id, teacher, 3, hour);
          database
            .prepare("INSERT INTO lesson_replacements VALUES (?, ?, ?, ?)")
            .run(
              result.row.id,
              replacement.row.id,
              "demo-admin-juliana",
              referenceDate.toISOString(),
            );
          inserted.replacements++;
        }
      }
    }
    database.exec("COMMIT");

    return inserted;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}
