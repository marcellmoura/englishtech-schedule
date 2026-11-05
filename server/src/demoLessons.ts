import type { DatabaseSync } from "node:sqlite";

export function seedDemoLessons(database: DatabaseSync, referenceDate = new Date()) {
  const student = database
    .prepare("SELECT id FROM users WHERE id = 'demo-student' AND role = 'student'")
    .get();
  const teacher = database
    .prepare("SELECT id FROM users WHERE id = 'demo-teacher' AND role = 'teacher'")
    .get();
  if (!student || !teacher) {
    throw new Error("Cadastre primeiro os usuários fictícios com seed:demo.");
  }

  let inserted = 0;
  database.exec("BEGIN IMMEDIATE");
  try {
    for (const [index, days] of [1, 8, 15].entries()) {
      const startsAt = new Date(referenceDate);
      startsAt.setUTCDate(startsAt.getUTCDate() + days);
      startsAt.setUTCHours(21, 0, 0, 0);
      const endsAt = new Date(startsAt.getTime() + 60 * 60 * 1000);
      const result = database
        .prepare(
          `
        INSERT INTO lessons (id, student_id, teacher_id, title, starts_at, ends_at)
        VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING
      `,
        )
        .run(
          `demo-lesson-${index + 1}`,
          student.id!,
          teacher.id!,
          "Aula individual de inglês",
          startsAt.toISOString(),
          endsAt.toISOString(),
        );
      inserted += Number(result.changes);
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }

  return inserted;
}
