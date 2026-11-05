import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import type { TestContext } from "node:test";
import { openDatabase } from "../src/database.ts";
import { createApp } from "../src/app.ts";

async function fixture(t: TestContext) {
  const db = openDatabase(":memory:");
  const tokens: Record<string, string> = {};
  for (const role of ["student", "teacher", "admin"]) {
    db.prepare(
      "INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, 'hash', ?)",
    ).run(role, `Nome ${role}`, `${role}@example.test`, role);
    tokens[role] = randomBytes(32).toString("base64url");
    db.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)").run(
      createHash("sha256").update(tokens[role]!).digest("hex"),
      role,
      Date.now(),
      Date.now() + 60000,
    );
  }
  for (const id of ["original", "replacement", "empty"]) {
    db.prepare(
      `INSERT INTO lessons
    (id, student_id, teacher_id, title, starts_at, ends_at) VALUES (?, 'student', 'teacher', 'Aula', '2099-11-05T21:00:00Z', '2099-11-05T22:00:00Z')`,
    ).run(id);
  }
  const server = createApp(db).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  return {
    db,
    get: (role = "admin", query = "") =>
      fetch(`http://127.0.0.1:${address.port}/history${query}`, {
        headers: role ? { Authorization: `Bearer ${tokens[role]}` } : {},
      }),
  };
}

for (const role of ["", "student", "teacher"]) {
  test(`histórico recusa ${role || "sem sessão"}`, async (t) => {
    const f = await fixture(t);
    const r = await f.get(role, "?role=admin");
    assert.equal(r.status, role ? 403 : 401);
    await r.text();
  });
}

test("histórico vazio não inventa eventos para aulas apenas cadastradas", async (t) => {
  const f = await fixture(t);
  const r = await f.get();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.deepEqual(await r.json(), { events: [], hasMore: false, nextOffset: null });
});

test("histórico reúne tipos, autores e datas originais com agendamento separado", async (t) => {
  const f = await fixture(t);
  for (const [index, type] of [
    "student-absence",
    "teacher-cancellation",
    "lesson-completed",
    "student-absent",
  ].entries()) {
    f.db
      .prepare(
        "INSERT INTO lesson_occurrences VALUES (?, 'original', ?, ?, ?, ?, '2099-11-05T21:00:00Z')",
      )
      .run(
        `e${index}`,
        type === "student-absence" ? "student" : "teacher",
        type,
        type === "student-absence" ? "replacement" : null,
        `2026-11-0${index + 1}T12:00:00Z`,
      );
  }
  f.db.exec(
    "INSERT INTO lesson_replacements VALUES ('original', 'replacement', 'admin', '2026-11-05T12:00:00Z')",
  );
  const before = f.db.prepare("SELECT * FROM lesson_occurrences ORDER BY id").all();
  const body = await (await f.get()).json();
  assert.deepEqual(
    body.events.map((e: { type: string }) => e.type),
    [
      "replacement-scheduled",
      "student-absent",
      "lesson-completed",
      "teacher-cancellation",
      "student-absence",
    ],
  );
  assert.equal(body.events[0].actorName, "Nome admin");
  assert.equal(body.events[0].replacementLessonId, "replacement");
  assert.equal(body.events[4].absenceType, "replacement");
  assert.equal(body.events[4].actorName, "Nome student");
  assert.equal(body.events[4].occurredAt, "2026-11-01T12:00:00.000Z");
  assert.equal(JSON.stringify(body).includes("password"), false);
  assert.equal(JSON.stringify(body).includes("token"), false);
  assert.deepEqual(f.db.prepare("SELECT * FROM lesson_occurrences ORDER BY id").all(), before);
  assert.equal((await (await f.get("admin", "?lessonId=original")).json()).events.length, 5);
  const replacement = await (await f.get("admin", "?lessonId=replacement")).json();
  assert.equal(replacement.events.length, 1);
  assert.equal(replacement.events[0].type, "replacement-scheduled");
  assert.equal((await (await f.get("admin", "?lessonId=empty")).json()).events.length, 0);
});

test("paginação determinística não repete registros e termina corretamente", async (t) => {
  const f = await fixture(t);
  for (let i = 0; i < 51; i++) {
    f.db
      .prepare(
        "INSERT INTO lessons (id, student_id, teacher_id, title, starts_at, ends_at) VALUES (?, 'student', 'teacher', 'Aula', '2099-11-05T21:00:00Z', '2099-11-05T22:00:00Z')",
      )
      .run(`l${i}`);
    f.db
      .prepare(
        "INSERT INTO lesson_occurrences VALUES (?, ?, 'teacher', 'lesson-completed', NULL, '2026-11-05T12:00:00Z', '2099-11-05T21:00:00Z')",
      )
      .run(`e${i}`, `l${i}`);
  }
  const first = await (await f.get()).json();
  const second = await (await f.get("admin", `?offset=${first.nextOffset}`)).json();
  assert.equal(first.events.length, 50);
  assert.equal(first.hasMore, true);
  assert.equal(first.nextOffset, 50);
  assert.equal(second.events.length, 1);
  assert.equal(second.hasMore, false);
  assert.equal(second.nextOffset, null);
  assert.equal(new Set([...first.events, ...second.events].map((e) => e.id)).size, 51);
});

for (const query of [
  "?offset=-1",
  "?offset=1.2",
  "?offset=abc",
  "?offset=1&offset=2",
  "?lessonId=",
  "?lessonId=a&lessonId=b",
  "?role=admin",
]) {
  test(`recusa filtro inválido ${query}`, async (t) => {
    const f = await fixture(t);
    const r = await f.get("admin", query);
    assert.equal(r.status, 400);
    await r.text();
  });
}

test("histórico recusa aula inexistente e conta administrativa desativada", async (t) => {
  const f = await fixture(t);
  const missing = await f.get("admin", "?lessonId=missing");
  assert.equal(missing.status, 404);
  await missing.text();
  f.db.exec("UPDATE users SET active = 0 WHERE id = 'admin'");
  const inactive = await f.get();
  assert.equal(inactive.status, 401);
  await inactive.text();
});

test("filtros combinam participantes/tipo e limites inclusivo/exclusivo pela data do registro", async (t) => {
  const f = await fixture(t);
  for (const [id, when] of [
    ["a", "2026-11-05T02:59:59.999Z"],
    ["b", "2026-11-05T03:00:00.000Z"],
    ["c", "2026-11-06T02:59:59.999Z"],
    ["d", "2026-11-06T03:00:00.000Z"],
  ]) {
    f.db
      .prepare(
        "INSERT INTO lessons (id,student_id,teacher_id,title,starts_at,ends_at) VALUES (?,'student','teacher','Aula','2099-11-05T21:00:00Z','2099-11-05T22:00:00Z')",
      )
      .run(id!);
    f.db
      .prepare(
        "INSERT INTO lesson_occurrences VALUES (?,?,'teacher','lesson-completed',NULL,?,'2099-11-05T21:00:00Z')",
      )
      .run(id!, id!, when!);
  }
  const q = new URLSearchParams({
    from: "2026-11-05T03:00:00.000Z",
    until: "2026-11-06T03:00:00.000Z",
    studentId: "student",
    teacherId: "teacher",
    type: "lesson-completed",
  });
  const body = await (await f.get("admin", "?" + q)).json();
  assert.deepEqual(
    body.events.map((e: { id: string }) => e.id),
    ["occurrence:c", "occurrence:b"],
  );
  q.set("teacherId", "missing");
  assert.equal((await (await f.get("admin", "?" + q)).json()).events.length, 0);
});

for (const query of [
  "?from=2026-02-31",
  "?from=2026-11-06T03:00:00.000Z&until=2026-11-05T03:00:00.000Z",
  "?type=unknown",
  "?studentId=a&studentId=b",
]) {
  test(`novo filtro inválido ${query}`, async (t) => {
    const f = await fixture(t);
    const r = await f.get("admin", query);
    assert.equal(r.status, 400);
    await r.text();
  });
}
