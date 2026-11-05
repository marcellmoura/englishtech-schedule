import type { DatabaseSync } from "node:sqlite";
import { hashPassword } from "./passwords.ts";

export const demoPassword = "123456";

export const demoUsers = [
  { id: "demo-student", name: "Marcell", email: "marcell@englishtech.com", role: "student" },
  { id: "demo-teacher", name: "Daniel", email: "daniel@englishtech.com", role: "teacher" },
  { id: "demo-admin", name: "Ana Teresa", email: "ana@englishtech.com", role: "admin" },
] as const;

export async function seedDemoUsers(database: DatabaseSync) {
  const prepared = [];
  for (const user of demoUsers) {
    prepared.push({ ...user, hash: await hashPassword(demoPassword) });
  }

  let inserted = 0;
  database.exec("BEGIN IMMEDIATE");
  try {
    for (const user of prepared) {
      const existing = database
        .prepare("SELECT id FROM users WHERE email = ? OR id = ?")
        .get(user.email, user.id);
      if (existing) {
        continue;
      }
      const result = database
        .prepare(
          `
        INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)
      `,
        )
        .run(user.id, user.name, user.email, user.hash, user.role);
      inserted += Number(result.changes);
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }

  return inserted;
}
