import { DatabaseSync } from "node:sqlite";
import { schemaVersion } from "./schema.ts";

export function inspectDatabase(path: string) {
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    database.exec("PRAGMA busy_timeout = 5000");
    const version = Number(database.prepare("PRAGMA user_version").get()!.user_version);
    const integrity = database
      .prepare("PRAGMA integrity_check")
      .all()
      .map((row) => row.integrity_check);
    const foreignKeyErrors = database.prepare("PRAGMA foreign_key_check").all().length;
    const invalidParticipants = Number(
      database
        .prepare(
          `SELECT count(*) total FROM lessons l
      JOIN users s ON s.id=l.student_id JOIN users t ON t.id=l.teacher_id
      WHERE s.role<>'student' OR t.role<>'teacher'`,
        )
        .get()!.total,
    );
    const counts = Object.fromEntries(
      ["users", "lessons", "lesson_occurrences", "lesson_replacements", "notifications"].map(
        (table) => [
          table,
          Number(database.prepare(`SELECT count(*) total FROM ${table}`).get()!.total),
        ],
      ),
    );

    return {
      ok:
        version === schemaVersion &&
        integrity.every((value) => value === "ok") &&
        foreignKeyErrors === 0 &&
        invalidParticipants === 0,
      schemaVersion: version,
      expectedSchemaVersion: schemaVersion,
      integrity,
      foreignKeyErrors,
      invalidParticipants,
      counts,
    };
  } finally {
    database.close();
  }
}
