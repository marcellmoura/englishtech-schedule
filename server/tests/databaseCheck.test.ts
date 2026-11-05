import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { openDatabase } from "../src/database.ts";
import { inspectDatabase } from "../src/databaseCheck.ts";

test("diagnóstico do banco é somente leitura e identifica vínculos com perfil errado", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "englishtech-dbcheck-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "db.sqlite");
  const db = openDatabase(path);
  db.exec(
    "INSERT INTO users(id,name,email,password_hash,role) VALUES('s','Aluno','s@example.test','hash','student'),('t','Professor','t@example.test','hash','teacher')",
  );
  db.exec(
    "INSERT INTO lessons(id,student_id,teacher_id,title,starts_at,ends_at) VALUES('l','s','t','Aula','2099-01-01T10:00:00Z','2099-01-01T11:00:00Z')",
  );
  const original = db.prepare("SELECT * FROM lessons").all();
  assert.equal(inspectDatabase(path).ok, true);
  assert.equal(inspectDatabase(path).counts.lessons, 1);
  assert.deepEqual(db.prepare("SELECT * FROM lessons").all(), original);
  db.exec("UPDATE users SET role='student' WHERE id='t'");
  assert.equal(inspectDatabase(path).ok, false);
  assert.equal(inspectDatabase(path).invalidParticipants, 1);
  db.close();
  const missing = join(directory, "missing.sqlite");
  assert.throws(() => inspectDatabase(missing));
  assert.equal(existsSync(missing), false);
});
