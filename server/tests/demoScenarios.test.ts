import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import type { TestContext } from "node:test";
import { openDatabase } from "../src/database.ts";
import { seedDemoUsers } from "../src/demoUsers.ts";
import { scenarioUsers, seedDemoScenarios } from "../src/demoScenarios.ts";
import { createApp } from "../src/app.ts";

const reference = new Date("2026-11-05T15:00:00.000Z");

async function fixture(t: TestContext) {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  await seedDemoUsers(db);

  return db;
}

test("cenários criam dados consistentes e são repetíveis sem redefinir alterações", async (t) => {
  const db = await fixture(t);
  const originalUsers = db.prepare("SELECT * FROM users ORDER BY id").all();
  assert.deepEqual(await seedDemoScenarios(db, reference), {
    users: 10,
    lessons: 63,
    occurrences: 30,
    replacements: 3,
  });
  for (const row of originalUsers) {
    assert.deepEqual(db.prepare("SELECT * FROM users WHERE id = ?").get(row.id!), row);
  }
  assert.equal(
    db.prepare("SELECT count(*) AS total FROM users WHERE role = 'admin'").get()?.total,
    2,
  );
  assert.equal(
    Number(
      db
        .prepare("SELECT count(*) AS total FROM lessons WHERE status = 'scheduled' AND ends_at < ?")
        .get(reference.toISOString())!.total,
    ) > 0,
    true,
  );
  assert.equal(
    Number(
      db
        .prepare("SELECT count(*) AS total FROM lessons WHERE starts_at > ?")
        .get(reference.toISOString())!.total,
    ) > 0,
    true,
  );
  assert.equal(db.prepare("SELECT count(*) AS total FROM lesson_replacements").get()?.total, 3);
  assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
  const overlap = db
    .prepare(
      `SELECT a.id FROM lessons a JOIN lessons b ON a.id < b.id
    AND (a.student_id = b.student_id OR a.teacher_id = b.teacher_id)
    AND julianday(a.starts_at) < julianday(b.ends_at) AND julianday(a.ends_at) > julianday(b.starts_at)`,
    )
    .all();
  assert.equal(overlap.length, 0);
  db.exec(
    "UPDATE users SET name = 'Nome alterado', active = 0 WHERE id = 'demo-student-bia'; UPDATE lessons SET status = 'completed' WHERE id = 'scenario-demo-student-bia-past-open'",
  );
  const users = db.prepare("SELECT * FROM users ORDER BY id").all();
  const lessons = db.prepare("SELECT * FROM lessons ORDER BY id").all();
  assert.deepEqual(await seedDemoScenarios(db, new Date("2027-01-01T12:00:00Z")), {
    users: 0,
    lessons: 0,
    occurrences: 0,
    replacements: 0,
  });
  assert.deepEqual(db.prepare("SELECT * FROM users ORDER BY id").all(), users);
  assert.deepEqual(db.prepare("SELECT * FROM lessons ORDER BY id").all(), lessons);
});

test("logins dos dez usuários novos funcionam e agendas respeitam os perfis", async (t) => {
  const db = await fixture(t);
  await seedDemoScenarios(db, reference);
  const server = createApp(db).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  for (const user of scenarioUsers) {
    const response: Response = await fetch(`http://127.0.0.1:${address.port}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: user.email, password: "123456" }),
    });
    assert.equal(response.status, 200, user.email);
    const session = await response.json();
    assert.equal(session.user.role, user.role);
    const lessons = await (
      await fetch(`http://127.0.0.1:${address.port}/lessons`, {
        headers: { Authorization: `Bearer ${session.token}` },
      })
    ).json();
    assert.ok(lessons.lessons.length > 0);
    if (user.role === "student") {
      assert.ok(lessons.lessons.every((l: { studentId: string }) => l.studentId === user.id));
    } else if (user.role === "teacher") {
      assert.ok(lessons.lessons.every((l: { teacherId: string }) => l.teacherId === user.id));
    } else {
      assert.equal(lessons.lessons.length, 63);
    }
  }
});

test("carga não sobrescreve e-mail conflitante e desfaz inserções parciais", async (t) => {
  const db = await fixture(t);
  db.prepare(
    "INSERT INTO users (id, name, email, password_hash, role) VALUES ('other', 'Outro', 'carolina@englishtech.com', 'hash', 'teacher')",
  ).run();
  await assert.rejects(seedDemoScenarios(db, reference), /conflitante/);
  assert.equal(db.prepare("SELECT count(*) AS total FROM users").get()?.total, 4);
  assert.equal(db.prepare("SELECT count(*) AS total FROM lessons").get()?.total, 0);
});

test("carga escolhe outro horário quando a aula existente ocupa o preferido", async (t) => {
  const db = await fixture(t);
  db.exec(`INSERT INTO users (id, name, email, password_hash, role) VALUES ('demo-teacher-clara', 'Clara', 'clara@englishtech.com', 'hash', 'teacher');
    INSERT INTO lessons (id, student_id, teacher_id, title, starts_at, ends_at) VALUES
    ('existing', 'demo-student', 'demo-teacher-clara', 'Preservada', '2026-10-22T11:00:00.000Z', '2026-10-22T12:00:00.000Z');`);
  const existing = db.prepare("SELECT * FROM lessons WHERE id = 'existing'").get();
  await seedDemoScenarios(db, reference);
  assert.deepEqual(db.prepare("SELECT * FROM lessons WHERE id = 'existing'").get(), existing);
  assert.notEqual(
    db
      .prepare("SELECT starts_at FROM lessons WHERE id = 'scenario-demo-student-bia-past-open'")
      .get()?.starts_at,
    existing?.starts_at,
  );
});
