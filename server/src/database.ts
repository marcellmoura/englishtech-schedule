import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

import {
  initialSchema,
  schemaVersion,
  sessionsSchema,
  occurrencesSchema,
  teacherCancellationSchema,
  lessonResultSchema,
  replacementsSchema,
  notificationsSchema,
  notificationSchedulesSchema,
} from "./schema.ts";

export const defaultDatabasePath = fileURLToPath(
  new URL("../data/englishtech.sqlite", import.meta.url),
);

export function openDatabase(databasePath: string) {
  if (databasePath !== ":memory:") {
    mkdirSync(dirname(resolve(databasePath)), { recursive: true });
  }

  const database = new DatabaseSync(databasePath);

  try {
    database.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    database.exec("BEGIN IMMEDIATE;");
    try {
      const version = database.prepare("PRAGMA user_version").get() as {
        user_version: number;
      };

      if (version.user_version > schemaVersion) {
        throw new Error("O banco possui uma versão mais nova que esta API.");
      }

      if (version.user_version < 1) {
        database.exec(initialSchema);
      }
      if (version.user_version < 2) {
        database.exec(sessionsSchema);
      }
      if (version.user_version < 3) {
        database.exec(occurrencesSchema);
      }
      if (version.user_version < 4) {
        database.exec(teacherCancellationSchema);
      }
      if (version.user_version < 5) {
        database.exec(lessonResultSchema);
      }
      if (version.user_version < 6) {
        database.exec(replacementsSchema);
      }
      if (version.user_version < 7) {
        database.exec(notificationsSchema);
      }
      if (version.user_version < 8) {
        database.exec(notificationSchedulesSchema);
      }
      database.exec(`PRAGMA user_version = ${schemaVersion};`);
      database.exec("COMMIT;");
    } catch (error) {
      database.exec("ROLLBACK;");
      throw error;
    }

    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}
