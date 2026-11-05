import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import type { TestContext } from "node:test";

import { schemaVersion } from "../src/schema.ts";
import { openDatabase } from "../src/database.ts";

function createDatabase(t: TestContext) {
  const database = openDatabase(":memory:");
  t.after(() => database.close());
  database
    .prepare(
      `
    INSERT INTO users (id, name, email, password_hash, role)
    VALUES (?, ?, ?, ?, ?)
  `,
    )
    .run("student", "Aluno de teste", "aluno@example.test", "hash-ficticio", "student");
  database
    .prepare(
      `
    INSERT INTO users (id, name, email, password_hash, role)
    VALUES (?, ?, ?, ?, ?)
  `,
    )
    .run("teacher", "Professor de teste", "professor@example.test", "hash-ficticio", "teacher");

  return database;
}

function insertLesson(
  database: DatabaseSync,
  options: {
    studentId?: string;
    startsAt?: string;
    endsAt?: string;
    status?: string;
    absenceType?: string | null;
  } = {},
) {
  database
    .prepare(
      `
    INSERT INTO lessons (id, student_id, teacher_id, title, starts_at, ends_at, status, absence_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `,
    )
    .run(
      "lesson",
      options.studentId ?? "student",
      "teacher",
      "Aula de teste",
      options.startsAt ?? "2099-11-12T21:00:00.000Z",
      options.endsAt ?? "2099-11-12T22:00:00.000Z",
      options.status ?? "scheduled",
      options.absenceType ?? null,
    );
}

test("cria o banco e preserva usuários/aulas após fechar e reabrir", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "englishtech-db-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "data", "schedule.sqlite");
  let database = openDatabase(path);
  try {
    database.exec(`
      INSERT INTO users (id, name, email, password_hash, role) VALUES
        ('student', 'Aluno', 'aluno@example.test', 'hash-ficticio', 'student'),
        ('teacher', 'Professor', 'professor@example.test', 'hash-ficticio', 'teacher');
    `);
    insertLesson(database);
  } finally {
    database.close();
  }
  database = openDatabase(path);
  try {
    assert.equal(database.prepare("SELECT count(*) AS count FROM users").get()?.count, 2);
    assert.equal(
      database.prepare("SELECT status FROM lessons WHERE id = ?").get("lesson")?.status,
      "scheduled",
    );
    assert.equal(database.prepare("PRAGMA user_version").get()?.user_version, schemaVersion);
  } finally {
    database.close();
  }

  const moduleUrl = new URL("../src/database.ts", import.meta.url).href;
  const result = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
    import { openDatabase } from ${JSON.stringify(moduleUrl)};
    const db = openDatabase(process.env.TEST_DB_PATH);
    console.log(db.prepare('SELECT count(*) AS count FROM lessons').get().count);
    db.close();
  `,
    ],
    { env: { ...process.env, TEST_DB_PATH: path }, encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), "1");
});

test("impede e-mail duplicado sem diferenciar maiúsculas/minúsculas", (t) => {
  const database = createDatabase(t);
  assert.throws(
    () =>
      database
        .prepare(
          `
    INSERT INTO users (id, name, email, password_hash, role)
    VALUES ('duplicate', 'Outro', 'ALUNO@example.test', 'hash-ficticio', 'student')
  `,
        )
        .run(),
    /UNIQUE/,
  );
});

test("impede usuário com perfil ou indicador de acesso inválido", (t) => {
  const database = createDatabase(t);
  assert.throws(
    () => database.prepare("UPDATE users SET role = 'owner' WHERE id = 'student'").run(),
    /CHECK/,
  );
  assert.throws(
    () => database.prepare("UPDATE users SET active = 2 WHERE id = 'student'").run(),
    /CHECK/,
  );
});

test("impede aula vinculada a usuário inexistente", (t) => {
  const database = createDatabase(t);
  assert.throws(() => insertLesson(database, { studentId: "missing" }), /FOREIGN KEY/);
});

test("impede remover usuário que ainda possui aula vinculada", (t) => {
  const database = createDatabase(t);
  insertLesson(database);
  assert.throws(
    () => database.prepare("DELETE FROM users WHERE id = 'student'").run(),
    /FOREIGN KEY/,
  );
});

for (const [label, options] of [
  ["data inválida", { startsAt: "invalida" }],
  ["término igual ao início", { endsAt: "2099-11-12T21:00:00.000Z" }],
  ["término anterior ao início", { endsAt: "2099-11-12T20:00:00.000Z" }],
  ["status desconhecido", { status: "unknown" }],
  ["ausência sem classificação", { status: "absence-reported" }],
  ["classificação de ausência em aula agendada", { absenceType: "counted" }],
] as const) {
  test(`rejeita ${label}`, (t) => {
    assert.throws(() => insertLesson(createDatabase(t), options), /CHECK/);
  });
}

test("aceita ausência classificada e protege contra versão futura do banco", (t) => {
  const database = createDatabase(t);
  insertLesson(database, { status: "absence-reported", absenceType: "replacement" });
  assert.equal(
    database.prepare("SELECT absence_type FROM lessons").get()?.absence_type,
    "replacement",
  );

  const directory = mkdtempSync(join(tmpdir(), "englishtech-version-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "schedule.sqlite");
  const newer = new DatabaseSync(path);
  newer.exec(`PRAGMA user_version = ${schemaVersion + 1}`);
  newer.close();
  assert.throws(() => openDatabase(path), /versão mais nova/);
});

test("migração da versão 1 preserva usuários/aulas e acrescenta sessões", async (t) => {
  const { initialSchema } = await import("../src/schema.ts");
  const directory = mkdtempSync(join(tmpdir(), "englishtech-migration-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "schedule.sqlite");
  const old = new DatabaseSync(path);
  old.exec(initialSchema);
  old.exec(`
    INSERT INTO users (id, name, email, password_hash, role) VALUES
      ('student', 'Aluno preservado', 'aluno@example.test', 'hash-preservado', 'student'),
      ('teacher', 'Professor', 'professor@example.test', 'hash-preservado', 'teacher');
    PRAGMA user_version = 1;
  `);
  insertLesson(old);
  old.close();
  const upgraded = openDatabase(path);
  try {
    assert.equal(upgraded.prepare("PRAGMA user_version").get()?.user_version, schemaVersion);
    assert.equal(
      upgraded.prepare("SELECT name FROM users WHERE id = 'student'").get()?.name,
      "Aluno preservado",
    );
    assert.equal(upgraded.prepare("SELECT count(*) AS count FROM lessons").get()?.count, 1);
    assert.equal(upgraded.prepare("SELECT count(*) AS count FROM sessions").get()?.count, 0);
  } finally {
    upgraded.close();
  }
});

test("migração 2→3 preserva aulas, usuários e sessões sem inventar histórico", async (t) => {
  const { initialSchema, sessionsSchema } = await import("../src/schema.ts");
  const directory = mkdtempSync(join(tmpdir(), "englishtech-migration3-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "schedule.sqlite");
  const old = new DatabaseSync(path);
  old.exec(initialSchema + sessionsSchema);
  old.exec(`INSERT INTO users (id, name, email, password_hash, role) VALUES
    ('student', 'Aluno', 's@example.test', 'hash', 'student'),
    ('teacher', 'Professor', 't@example.test', 'hash', 'teacher');
    PRAGMA user_version = 2;`);
  insertLesson(old);
  old.prepare("INSERT INTO sessions VALUES (?, 'student', 1, 9999999999999)").run("a".repeat(64));
  old.close();
  const upgraded = openDatabase(path);
  try {
    assert.equal(upgraded.prepare("SELECT count(*) AS count FROM users").get()?.count, 2);
    assert.equal(upgraded.prepare("SELECT count(*) AS count FROM lessons").get()?.count, 1);
    assert.equal(upgraded.prepare("SELECT count(*) AS count FROM sessions").get()?.count, 1);
    assert.equal(
      upgraded.prepare("SELECT count(*) AS count FROM lesson_occurrences").get()?.count,
      0,
    );
    assert.equal(upgraded.prepare("PRAGMA user_version").get()?.user_version, schemaVersion);
  } finally {
    upgraded.close();
  }
});

test("migração 3→4 preserva integralmente as ausências anteriores, aulas e sessões", async (t) => {
  const { initialSchema, sessionsSchema, occurrencesSchema } = await import("../src/schema.ts");
  const directory = mkdtempSync(join(tmpdir(), "englishtech-migration4-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "schedule.sqlite");
  const old = new DatabaseSync(path);
  old.exec(initialSchema + sessionsSchema + occurrencesSchema);
  old.exec(`INSERT INTO users (id, name, email, password_hash, role) VALUES
    ('student', 'Aluno', 's@example.test', 'hash', 'student'),
    ('teacher', 'Professor', 't@example.test', 'hash', 'teacher'); PRAGMA user_version = 3;`);
  insertLesson(old, { status: "absence-reported", absenceType: "replacement" });
  old.prepare("INSERT INTO sessions VALUES (?, 'student', 1, 9999999999999)").run("a".repeat(64));
  old.exec(`INSERT INTO lesson_occurrences VALUES ('event', 'lesson', 'student', 'student-absence',
    'replacement', '2026-11-05T12:00:00.000Z', '2099-11-12T21:00:00.000Z')`);
  const expected = old.prepare("SELECT * FROM lesson_occurrences").all();
  old.close();
  let upgraded = openDatabase(path);
  assert.deepEqual(upgraded.prepare("SELECT * FROM lesson_occurrences").all(), expected);
  assert.equal(upgraded.prepare("SELECT count(*) AS count FROM sessions").get()?.count, 1);
  assert.equal(
    upgraded.prepare("SELECT absence_type FROM lessons").get()?.absence_type,
    "replacement",
  );
  assert.equal(upgraded.prepare("PRAGMA foreign_key_check").all().length, 0);
  upgraded.close();
  upgraded = openDatabase(path);
  assert.deepEqual(upgraded.prepare("SELECT * FROM lesson_occurrences").all(), expected);
  upgraded.close();
});

test("migração 4→5 preserva ausências e cancelamentos com seus autores e datas", async (t) => {
  const { initialSchema, sessionsSchema, occurrencesSchema, teacherCancellationSchema } =
    await import("../src/schema.ts");
  const directory = mkdtempSync(join(tmpdir(), "englishtech-migration5-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "schedule.sqlite");
  const old = new DatabaseSync(path);
  old.exec(initialSchema + sessionsSchema + occurrencesSchema + teacherCancellationSchema);
  old.exec(`INSERT INTO users (id, name, email, password_hash, role) VALUES
    ('student', 'Aluno', 's@example.test', 'hash', 'student'),
    ('teacher', 'Professor', 't@example.test', 'hash', 'teacher'); PRAGMA user_version = 4;`);
  insertLesson(old, { status: "absence-reported", absenceType: "counted" });
  old.exec(`INSERT INTO lessons (id, student_id, teacher_id, title, starts_at, ends_at, status)
    VALUES ('cancelled', 'student', 'teacher', 'Aula', '2099-11-13T21:00:00Z', '2099-11-13T22:00:00Z', 'cancelled-by-teacher');
    INSERT INTO lesson_occurrences VALUES
    ('absence', 'lesson', 'student', 'student-absence', 'counted', '2026-11-05T12:00:00Z', '2099-11-12T21:00:00Z'),
    ('cancel', 'cancelled', 'teacher', 'teacher-cancellation', NULL, '2026-11-05T13:00:00Z', '2099-11-13T21:00:00Z');`);
  old.prepare("INSERT INTO sessions VALUES (?, 'teacher', 1, 9999999999999)").run("a".repeat(64));
  const expected = old.prepare("SELECT * FROM lesson_occurrences ORDER BY id").all();
  old.close();
  const upgraded = openDatabase(path);
  try {
    assert.deepEqual(
      upgraded.prepare("SELECT * FROM lesson_occurrences ORDER BY id").all(),
      expected,
    );
    assert.equal(upgraded.prepare("SELECT count(*) AS count FROM sessions").get()?.count, 1);
    assert.equal(upgraded.prepare("SELECT count(*) AS count FROM lessons").get()?.count, 2);
    assert.equal(upgraded.prepare("PRAGMA foreign_key_check").all().length, 0);
    assert.equal(upgraded.prepare("PRAGMA user_version").get()?.user_version, schemaVersion);
  } finally {
    upgraded.close();
  }
});

test("migração desde versão 6 preserva aulas e usuários, sem inventar avisos retroativos", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "englishtech-migration7-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "db.sqlite");
  const database = createDatabase(t);
  insertLesson(database);
  database.prepare("VACUUM INTO ?").run(path);
  const old = new DatabaseSync(path);
  old.exec("DROP TABLE notifications; PRAGMA user_version=6;");
  old.close();
  const upgraded = openDatabase(path);
  try {
    assert.equal(upgraded.prepare("SELECT count(*) total FROM users").get()?.total, 2);
    assert.equal(upgraded.prepare("SELECT count(*) total FROM lessons").get()?.total, 1);
    assert.equal(upgraded.prepare("SELECT count(*) total FROM notifications").get()?.total, 0);
  } finally {
    upgraded.close();
  }
});

test("migração 7→8 preserva avisos antigos e leitura sem inventar horários anteriores", async (t) => {
  const { notificationsSchema } = await import("../src/schema.ts");
  const directory = mkdtempSync(join(tmpdir(), "englishtech-migration8-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "db.sqlite");
  const memory = createDatabase(t);
  insertLesson(memory);
  memory.prepare("VACUUM INTO ?").run(path);
  const old = new DatabaseSync(path);
  old.exec("DROP TABLE notifications;" + notificationsSchema + "PRAGMA user_version=7;");
  old
    .prepare(
      "INSERT INTO notifications(id,recipient_id,lesson_id,event_key,title,message,lesson_starts_at,created_at,read_at) VALUES('n','student','lesson','old:lesson','Aviso antigo','Mensagem original',?,?,?)",
    )
    .run("2099-11-12T21:00:00.000Z", "2026-11-05T12:00:00.000Z", "2026-11-05T13:00:00.000Z");
  old.close();
  const upgraded = openDatabase(path);
  try {
    const row = upgraded.prepare("SELECT * FROM notifications WHERE id='n'").get()!;
    assert.equal(row.message, "Mensagem original");
    assert.equal(row.read_at, "2026-11-05T13:00:00.000Z");
    assert.equal(row.previous_starts_at, null);
    assert.equal(row.previous_ends_at, null);
    assert.equal(row.lesson_ends_at, null);
    assert.equal(upgraded.prepare("SELECT count(*) n FROM lessons").get()!.n, 1);
    assert.equal(upgraded.prepare("PRAGMA user_version").get()!.user_version, schemaVersion);
    assert.equal(upgraded.prepare("PRAGMA foreign_key_check").all().length, 0);
  } finally {
    upgraded.close();
  }
});

test("horários anterior/novo de avisos persistem ao reabrir o banco", async (t) => {
  const { createLesson, updateLesson } = await import("../src/lessonWrites.ts");
  const directory = mkdtempSync(join(tmpdir(), "englishtech-notice-snapshot-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const memory = createDatabase(t);
  memory
    .prepare(
      "INSERT INTO users(id,name,email,role,password_hash) VALUES('admin','Admin','admin@example.test','admin','hash')",
    )
    .run();
  const id = createLesson(
    memory,
    { studentId: "student", teacherId: "teacher", startsAt: "2099-12-10T21:00:00.000Z" },
    "admin",
  );
  updateLesson(memory, id, { startsAt: "2099-12-11T21:00:00.000Z" }, "admin");
  const expected = memory.prepare("SELECT * FROM notifications ORDER BY id").all();
  const path = join(directory, "db.sqlite");
  memory.prepare("VACUUM INTO ?").run(path);
  const reopened = openDatabase(path);
  try {
    assert.deepEqual(reopened.prepare("SELECT * FROM notifications ORDER BY id").all(), expected);
  } finally {
    reopened.close();
  }
});
