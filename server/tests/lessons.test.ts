import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import test from "node:test";
import type { TestContext } from "node:test";
import { createApp } from "../src/app.ts";
import { openDatabase } from "../src/database.ts";
import { seedDemoLessons } from "../src/demoLessons.ts";

async function fixture(t: TestContext, path = ":memory:") {
  const database = openDatabase(path);
  const roles = {
    s1: "student",
    s2: "student",
    empty: "student",
    t1: "teacher",
    t2: "teacher",
    admin: "admin",
  };
  const tokens: Record<string, string> = {};
  for (const [id, role] of Object.entries(roles)) {
    database
      .prepare("INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)")
      .run(id, `Nome ${id}`, `${id}@example.test`, "hash-ficticio", role);
    tokens[id] = randomBytes(32).toString("base64url");
    database
      .prepare(
        "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
      )
      .run(
        createHash("sha256").update(tokens[id]).digest("hex"),
        id,
        Date.now(),
        Date.now() + 60000,
      );
  }
  for (const [id, student, teacher, day] of [
    ["l3", "s2", "t2", "19"],
    ["l1", "s1", "t1", "05"],
    ["l2", "s2", "t1", "12"],
  ]) {
    database
      .prepare(
        "INSERT INTO lessons (id, student_id, teacher_id, title, starts_at, ends_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        id,
        student,
        teacher,
        "Aula de teste",
        `2099-11-${day}T21:00:00.000Z`,
        `2099-11-${day}T22:00:00.000Z`,
      );
  }
  const server = createApp(database).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const close = async () => {
    if (server.listening) {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
    if (database.isOpen) {
      database.close();
    }
  };
  t.after(close);

  return {
    database,
    close,
    write: (user: string, path: string, body: unknown, method = "POST") =>
      fetch(`http://127.0.0.1:${address.port}${path}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(user ? { Authorization: `Bearer ${tokens[user]}` } : {}),
        },
        body: JSON.stringify(body),
      }),
    get: (id: string, query = "") =>
      fetch(`http://127.0.0.1:${address.port}/lessons${query}`, {
        headers: id ? { Authorization: `Bearer ${tokens[id]}` } : {},
      }),
  };
}

for (const [user, expected] of [
  ["s1", ["l1"]],
  ["s2", ["l2", "l3"]],
  ["t1", ["l1", "l2"]],
  ["t2", ["l3"]],
  ["admin", ["l1", "l2", "l3"]],
  ["empty", []],
] as const) {
  test(`agenda de ${user} contém somente as aulas autorizadas e ordenadas`, async (t) => {
    const f = await fixture(t);
    const response = await f.get(user);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.json();
    assert.deepEqual(
      body.lessons.map((item: { id: string }) => item.id),
      expected,
    );
    assert.equal(JSON.stringify(body).includes("password"), false);
    if (body.lessons.length) {
      assert.equal(typeof body.lessons[0].studentName, "string");
      assert.equal(typeof body.lessons[0].teacherName, "string");
      assert.match(body.lessons[0].startsAt, /Z$/);
      assert.match(body.lessons[0].endsAt, /Z$/);
    }
  });
}

test("não aceita identidade/perfil de consulta fornecidos pelo cliente", async (t) => {
  const f = await fixture(t);
  const response = await f.get("s1", "?studentId=s2&teacherId=t2&role=admin");
  assert.deepEqual(
    (await response.json()).lessons.map((item: { id: string }) => item.id),
    ["l1"],
  );
});

test("recusa consulta sem sessão ou após desativação", async (t) => {
  const f = await fixture(t);
  const noSession = await f.get("");
  assert.equal(noSession.status, 401);
  await noSession.text();
  f.database.prepare("UPDATE users SET active = 0 WHERE id = 's1'").run();
  const inactive = await f.get("s1");
  assert.equal(inactive.status, 401);
  await inactive.text();
});

test("seed de aulas é repetível e preserva alterações já existentes", (t) => {
  const database = openDatabase(":memory:");
  t.after(() => database.close());
  database.exec(`INSERT INTO users (id, name, email, password_hash, role) VALUES
    ('demo-student', 'Aluno', 'aluno@example.test', 'hash', 'student'),
    ('demo-teacher', 'Professor', 'professor@example.test', 'hash', 'teacher');`);
  assert.equal(seedDemoLessons(database, new Date("2026-11-05T12:00:00Z")), 3);
  database.exec("UPDATE lessons SET title = 'Título preservado' WHERE id = 'demo-lesson-1'");
  assert.equal(seedDemoLessons(database, new Date("2026-12-05T12:00:00Z")), 0);
  assert.equal(
    database.prepare("SELECT title FROM lessons WHERE id = 'demo-lesson-1'").get()?.title,
    "Título preservado",
  );
  assert.equal(
    database.prepare("SELECT starts_at FROM lessons WHERE id = 'demo-lesson-1'").get()?.starts_at,
    "2026-11-06T21:00:00.000Z",
  );
});

const valid = { studentId: "s1", teacherId: "t1", startsAt: "2099-11-06T21:00:00.000Z" };

test("administrativo cadastra e edita mantendo ID, vínculos, título e duração", async (t) => {
  const f = await fixture(t);
  const created = await f.write("admin", "/lessons", valid);
  assert.equal(created.status, 201);
  const original = (await created.json()).lesson;
  assert.equal(original.endsAt, "2099-11-06T22:00:00.000Z");
  const edited = await f.write(
    "admin",
    `/lessons/${original.id}`,
    { startsAt: "2099-11-07T20:30:00.000Z" },
    "PUT",
  );
  assert.equal(edited.status, 200);
  const result = (await edited.json()).lesson;
  for (const key of ["id", "studentId", "teacherId", "title", "status"]) {
    assert.equal(result[key], original[key]);
  }
  assert.equal(result.startsAt, "2099-11-07T20:30:00.000Z");
  assert.equal(result.endsAt, "2099-11-07T21:30:00.000Z");
});

for (const user of ["s1", "t1", ""]) {
  test(`bloqueia gravações para ${user || "sem sessão"}`, async (t) => {
    const f = await fixture(t);
    for (const method of ["POST", "PUT"]) {
      const response = await f.write(
        user,
        method === "POST" ? "/lessons" : "/lessons/l1",
        method === "POST" ? valid : { startsAt: valid.startsAt },
        method,
      );
      assert.equal(response.status, user ? 403 : 401);
      await response.text();
    }
  });
}

for (const startsAt of [
  "2099-11-05T20:30:00.000Z",
  "2099-11-05T21:00:00.000Z",
  "2099-11-05T21:30:00.000Z",
]) {
  test(`impede sobreposição em ${startsAt}`, async (t) => {
    const f = await fixture(t);
    const response = await f.write("admin", "/lessons", { ...valid, startsAt });
    assert.equal(response.status, 409);
    await response.text();
    assert.equal(f.database.prepare("SELECT count(*) AS count FROM lessons").get()?.count, 3);
  });
}

for (const startsAt of ["2099-11-05T20:00:00.000Z", "2099-11-05T22:00:00.000Z"]) {
  test(`permite limite de intervalo adjacente em ${startsAt}`, async (t) => {
    const f = await fixture(t);
    const response = await f.write("admin", "/lessons", { ...valid, startsAt });
    assert.equal(response.status, 201);
    await response.text();
  });
}

test("conflito é por aluno OU professor; pessoas diferentes podem compartilhar horário", async (t) => {
  const f = await fixture(t);
  for (const pair of [
    { studentId: "s1", teacherId: "t2" },
    { studentId: "s2", teacherId: "t1" },
  ]) {
    const response = await f.write("admin", "/lessons", {
      ...pair,
      startsAt: "2099-11-05T21:00:00.000Z",
    });
    assert.equal(response.status, 409);
    await response.text();
  }
  const parallel = await f.write("admin", "/lessons", {
    studentId: "s2",
    teacherId: "t2",
    startsAt: "2099-11-05T21:00:00.000Z",
  });
  assert.equal(parallel.status, 201);
  await parallel.text();
});

for (const [label, body] of [
  ["data passada", { ...valid, startsAt: "2000-01-01T18:00:00.000Z" }],
  ["data inexistente", { ...valid, startsAt: "2099-02-31T18:00:00.000Z" }],
  ["formato inválido", { ...valid, startsAt: "06/11/2099" }],
  ["sem data", { studentId: "s1", teacherId: "t1" }],
  ["perfil inválido", { ...valid, studentId: "t1" }],
  ["usuário inexistente", { ...valid, teacherId: "missing" }],
  ["status adulterado", { ...valid, status: "completed" }],
  ["corpo inválido", []],
] as const) {
  test(`rejeita ${label} sem gravar`, async (t) => {
    const f = await fixture(t);
    const response = await f.write("admin", "/lessons", body);
    assert.equal(response.status, 400);
    await response.text();
    assert.equal(f.database.prepare("SELECT count(*) AS count FROM lessons").get()?.count, 3);
  });
}

test("impede cadastro com participante desativado", async (t) => {
  const f = await fixture(t);
  f.database.exec("UPDATE users SET active = 0 WHERE id = 's1'");
  const response = await f.write("admin", "/lessons", valid);
  assert.equal(response.status, 400);
  await response.text();
});

test("edição ignora o próprio ID no conflito e preserva duração original", async (t) => {
  const f = await fixture(t);
  f.database.exec("UPDATE lessons SET ends_at = '2099-11-05T22:30:00.000Z' WHERE id = 'l1'");
  const response = await f.write(
    "admin",
    "/lessons/l1",
    { startsAt: "2099-11-05T21:00:00.000Z" },
    "PUT",
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).lesson.endsAt, "2099-11-05T22:30:00.000Z");
});

test("edição conflitante faz rollback sem alterar o registro", async (t) => {
  const f = await fixture(t);
  const response = await f.write(
    "admin",
    "/lessons/l1",
    { startsAt: "2099-11-12T21:00:00.000Z" },
    "PUT",
  );
  assert.equal(response.status, 409);
  await response.text();
  assert.equal(
    f.database.prepare("SELECT starts_at FROM lessons WHERE id = 'l1'").get()?.starts_at,
    "2099-11-05T21:00:00.000Z",
  );
});

test("edição recusa ID inexistente, ocorrência e alteração de participantes", async (t) => {
  const f = await fixture(t);
  const missing = await f.write("admin", "/lessons/missing", { startsAt: valid.startsAt }, "PUT");
  assert.equal(missing.status, 404);
  await missing.text();
  const forbidden = await f.write(
    "admin",
    "/lessons/l1",
    { startsAt: valid.startsAt, studentId: "s2" },
    "PUT",
  );
  assert.equal(forbidden.status, 400);
  await forbidden.text();
  f.database.exec("UPDATE lessons SET status = 'completed' WHERE id = 'l1'");
  const completed = await f.write("admin", "/lessons/l1", { startsAt: valid.startsAt }, "PUT");
  assert.equal(completed.status, 409);
  await completed.text();
  assert.equal(
    f.database.prepare("SELECT status FROM lessons WHERE id = 'l1'").get()?.status,
    "completed",
  );
});

test("pedidos simultâneos para mesmo intervalo criam somente uma aula", async (t) => {
  const f = await fixture(t);
  const responses = await Promise.all([
    f.write("admin", "/lessons", valid),
    f.write("admin", "/lessons", valid),
  ]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
  for (const response of responses) {
    await response.text();
  }
  assert.equal(f.database.prepare("SELECT count(*) AS count FROM lessons").get()?.count, 4);
});

test("cadastro e edição por HTTP persistem após fechar e reabrir o banco", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "englishtech-write-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "schedule.sqlite");
  const f = await fixture(t, path);
  const original = await (await f.write("admin", "/lessons", valid)).json();
  const response = await f.write(
    "admin",
    `/lessons/${original.lesson.id}`,
    { startsAt: "2099-11-08T20:00:00.000Z" },
    "PUT",
  );
  assert.equal(response.status, 200);
  await response.text();
  await f.close();
  const reopened = openDatabase(path);
  try {
    assert.equal(
      reopened.prepare("SELECT starts_at FROM lessons WHERE id = ?").get(original.lesson.id)
        ?.starts_at,
      "2099-11-08T20:00:00.000Z",
    );
  } finally {
    reopened.close();
  }
});

for (const user of ["", "t1", "admin", "s2"]) {
  test(`ausência recusa perfil ou propriedade inválida: ${user || "sem sessão"}`, async (t) => {
    const f = await fixture(t);
    const response = await f.write(user, "/lessons/l1/absence", {});
    assert.equal(response.status, !user ? 401 : user === "s2" ? 404 : 403);
    await response.text();
    assert.equal(
      f.database.prepare("SELECT count(*) AS count FROM lesson_occurrences").get()?.count,
      0,
    );
  });
}

for (const offset of [86400001, 86400000, 86399999, 1, 0, -1]) {
  test(`regra de ausência no limite ${offset}ms, pelo relógio do servidor`, async (t) => {
    const { reportStudentAbsence } = await import("../src/lessonWrites.ts");
    const f = await fixture(t);
    const start = Date.parse("2099-11-05T21:00:00.000Z");
    const now = start - offset;
    if (offset <= 0) {
      assert.throws(
        () => reportStudentAbsence(f.database, "l1", "s1", {}, () => now),
        /antes do início/,
      );
      assert.equal(
        f.database.prepare("SELECT status FROM lessons WHERE id = 'l1'").get()?.status,
        "scheduled",
      );

      return;
    }
    reportStudentAbsence(f.database, "l1", "s1", {}, () => now);
    const type = offset >= 86400000 ? "replacement" : "counted";
    assert.equal(
      f.database.prepare("SELECT absence_type FROM lessons WHERE id = 'l1'").get()?.absence_type,
      type,
    );
    const event = f.database.prepare("SELECT * FROM lesson_occurrences").get();
    assert.equal(event?.actor_id, "s1");
    assert.equal(event?.reported_at, new Date(now).toISOString());
    assert.equal(event?.absence_type, type);
    assert.throws(() => reportStudentAbsence(f.database, "l1", "s1", {}, () => now), /já possui/);
    assert.equal(
      f.database.prepare("SELECT count(*) AS count FROM lesson_occurrences").get()?.count,
      1,
    );
  });
}

test("ausência HTTP persiste histórico e status após reabrir, visível aos participantes", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "englishtech-absence-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "schedule.sqlite");
  const f = await fixture(t, path);
  const responses = await Promise.all([
    f.write("s1", "/lessons/l1/absence", {}),
    f.write("s1", "/lessons/l1/absence", {}),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  for (const response of responses) {
    await response.text();
  }
  for (const user of ["s1", "t1", "admin"]) {
    const body = await (await f.get(user)).json();
    assert.equal(
      body.lessons.find((l: { id: string }) => l.id === "l1").status,
      "absence-reported",
    );
  }
  await f.close();
  const reopened = openDatabase(path);
  try {
    assert.equal(
      reopened.prepare("SELECT absence_type FROM lessons WHERE id = 'l1'").get()?.absence_type,
      "replacement",
    );
    assert.equal(
      reopened.prepare("SELECT count(*) AS count FROM lesson_occurrences").get()?.count,
      1,
    );
  } finally {
    reopened.close();
  }
});

test("ausência rejeita adulteração, aula inexistente, passada ou com ocorrência", async (t) => {
  const f = await fixture(t);
  for (const body of [
    { absenceType: "replacement" },
    { reportedAt: "2099-01-01" },
    { studentId: "s2" },
    [],
  ]) {
    const response = await f.write("s1", "/lessons/l1/absence", body);
    assert.equal(response.status, 400);
    await response.text();
  }
  const missing = await f.write("s1", "/lessons/missing/absence", {});
  assert.equal(missing.status, 404);
  await missing.text();
  f.database.exec("UPDATE lessons SET starts_at = '2000-01-01T21:00:00.000Z' WHERE id = 'l1'");
  const past = await f.write("s1", "/lessons/l1/absence", {});
  assert.equal(past.status, 409);
  await past.text();
  f.database.exec("UPDATE lessons SET status = 'completed' WHERE id = 'l1'");
  const completed = await f.write("s1", "/lessons/l1/absence", {});
  assert.equal(completed.status, 409);
  await completed.text();
  assert.equal(
    f.database.prepare("SELECT count(*) AS count FROM lesson_occurrences").get()?.count,
    0,
  );
});

test("falha no histórico desfaz também a mudança de status", async (t) => {
  const { reportStudentAbsence } = await import("../src/lessonWrites.ts");
  const f = await fixture(t);
  f.database.exec(
    "CREATE TRIGGER reject_occurrence BEFORE INSERT ON lesson_occurrences BEGIN SELECT RAISE(ABORT, 'teste de falha'); END",
  );
  assert.throws(() => reportStudentAbsence(f.database, "l1", "s1", {}), /teste de falha/);
  assert.equal(
    f.database.prepare("SELECT status FROM lessons WHERE id = 'l1'").get()?.status,
    "scheduled",
  );
});

for (const user of ["", "s1", "admin", "t2"]) {
  test(`cancelamento docente recusa perfil/propriedade: ${user || "sem sessão"}`, async (t) => {
    const f = await fixture(t);
    const response = await f.write(user, "/lessons/l1/cancel", {});
    assert.equal(response.status, !user ? 401 : user === "t2" ? 404 : 403);
    await response.text();
    assert.equal(
      f.database.prepare("SELECT count(*) AS count FROM lesson_occurrences").get()?.count,
      0,
    );
    assert.equal(
      f.database.prepare("SELECT status FROM lessons WHERE id = 'l1'").get()?.status,
      "scheduled",
    );
  });
}

test("professor cancela aula escolhida, salva autor e horário, sem alterar as outras", async (t) => {
  const f = await fixture(t);
  const before = Date.now();
  const response = await f.write("t1", "/lessons/l2/cancel", {});
  assert.equal(response.status, 200);
  const saved = (await response.json()).lesson;
  assert.equal(saved.id, "l2");
  assert.equal(saved.status, "cancelled-by-teacher");
  assert.equal(saved.absenceType, undefined);
  assert.equal(
    f.database.prepare("SELECT status FROM lessons WHERE id = 'l1'").get()?.status,
    "scheduled",
  );
  const event = f.database.prepare("SELECT * FROM lesson_occurrences WHERE lesson_id = 'l2'").get();
  assert.equal(event?.actor_id, "t1");
  assert.equal(event?.type, "teacher-cancellation");
  assert.equal(event?.absence_type, null);
  assert.equal(event?.starts_at, saved.startsAt);
  assert.ok(Date.parse(String(event?.reported_at)) >= before);
  for (const user of ["s2", "t1", "admin"]) {
    const list = (await (await f.get(user)).json()).lessons;
    assert.equal(list.find((l: { id: string }) => l.id === "l2").status, "cancelled-by-teacher");
  }
});

test("cancelamento persiste após reabrir e tentativas repetidas não duplicam histórico", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "englishtech-cancel-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "schedule.sqlite");
  const f = await fixture(t, path);
  const responses = await Promise.all([
    f.write("t1", "/lessons/l1/cancel", {}),
    f.write("t1", "/lessons/l1/cancel", {}),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  for (const response of responses) {
    await response.text();
  }
  await f.close();
  const reopened = openDatabase(path);
  try {
    assert.equal(
      reopened.prepare("SELECT status FROM lessons WHERE id = 'l1'").get()?.status,
      "cancelled-by-teacher",
    );
    assert.equal(
      reopened.prepare("SELECT count(*) AS count FROM lesson_occurrences").get()?.count,
      1,
    );
  } finally {
    reopened.close();
  }
});

for (const status of ["completed", "student-absent", "absence-reported", "cancelled-by-teacher"]) {
  test(`cancelamento não sobrescreve ${status}`, async (t) => {
    const f = await fixture(t);
    f.database
      .prepare("UPDATE lessons SET status = ?, absence_type = ? WHERE id = 'l1'")
      .run(status, status === "absence-reported" ? "counted" : null);
    const response = await f.write("t1", "/lessons/l1/cancel", {});
    assert.equal(response.status, 409);
    await response.text();
    assert.equal(
      f.database.prepare("SELECT status FROM lessons WHERE id = 'l1'").get()?.status,
      status,
    );
    assert.equal(
      f.database.prepare("SELECT count(*) AS count FROM lesson_occurrences").get()?.count,
      0,
    );
  });
}

for (const remaining of [1, 0, -1]) {
  test(`cancelamento respeita início da aula: ${remaining}ms restantes`, async (t) => {
    const { cancelLessonByTeacher } = await import("../src/lessonWrites.ts");
    const f = await fixture(t);
    const start = Date.parse("2099-11-05T21:00:00.000Z");
    if (remaining > 0) {
      cancelLessonByTeacher(f.database, "l1", "t1", {}, () => start - remaining);
      assert.equal(
        f.database.prepare("SELECT status FROM lessons WHERE id = 'l1'").get()?.status,
        "cancelled-by-teacher",
      );
    } else {
      assert.throws(
        () => cancelLessonByTeacher(f.database, "l1", "t1", {}, () => start - remaining),
        /antes do início/,
      );
    }
  });
}

test("cancelamento recusa campos adulterados, ID ausente e professor desativado", async (t) => {
  const f = await fixture(t);
  for (const body of [
    { teacherId: "t2" },
    { status: "completed" },
    { reportedAt: "2000-01-01" },
    [],
  ]) {
    const response = await f.write("t1", "/lessons/l1/cancel", body);
    assert.equal(response.status, 400);
    await response.text();
  }
  const missing = await f.write("t1", "/lessons/missing/cancel", {});
  assert.equal(missing.status, 404);
  await missing.text();
  f.database.exec("UPDATE users SET active = 0 WHERE id = 't1'");
  const inactive = await f.write("t1", "/lessons/l1/cancel", {});
  assert.equal(inactive.status, 401);
  await inactive.text();
});

test("concorrência de ausência e cancelamento mantém apenas a primeira ocorrência", async (t) => {
  const f = await fixture(t);
  const responses = await Promise.all([
    f.write("s1", "/lessons/l1/absence", {}),
    f.write("t1", "/lessons/l1/cancel", {}),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  for (const response of responses) {
    await response.text();
  }
  assert.equal(
    f.database.prepare("SELECT count(*) AS count FROM lesson_occurrences").get()?.count,
    1,
  );
});

test("falha ao salvar histórico do cancelamento desfaz o status", async (t) => {
  const { cancelLessonByTeacher } = await import("../src/lessonWrites.ts");
  const f = await fixture(t);
  f.database.exec(
    "CREATE TRIGGER reject_cancel BEFORE INSERT ON lesson_occurrences BEGIN SELECT RAISE(ABORT, 'falha simulada'); END",
  );
  assert.throws(() => cancelLessonByTeacher(f.database, "l1", "t1", {}), /falha simulada/);
  assert.equal(
    f.database.prepare("SELECT status FROM lessons WHERE id = 'l1'").get()?.status,
    "scheduled",
  );
});

function endLesson(f: Awaited<ReturnType<typeof fixture>>, id = "l1") {
  f.database
    .prepare(
      "UPDATE lessons SET starts_at = '2000-01-01T21:00:00.000Z', ends_at = '2000-01-01T22:00:00.000Z' WHERE id = ?",
    )
    .run(id);
}

for (const status of ["completed", "student-absent"]) {
  test(`professor registra ${status} na aula escolhida e envolvidos consultam`, async (t) => {
    const f = await fixture(t);
    endLesson(f, "l2");
    const response = await f.write("t1", "/lessons/l2/result", { status });
    assert.equal(response.status, 200);
    const saved = (await response.json()).lesson;
    assert.equal(saved.id, "l2");
    assert.equal(saved.status, status);
    assert.equal(saved.absenceType, undefined);
    const event = f.database.prepare("SELECT * FROM lesson_occurrences").get();
    assert.equal(event?.actor_id, "t1");
    assert.equal(event?.type, status === "completed" ? "lesson-completed" : "student-absent");
    assert.equal(event?.starts_at, saved.startsAt);
    assert.ok(Number.isFinite(Date.parse(String(event?.reported_at))));
    assert.equal(
      f.database.prepare("SELECT status FROM lessons WHERE id = 'l1'").get()?.status,
      "scheduled",
    );
    for (const user of ["s2", "t1", "admin"]) {
      const list = (await (await f.get(user)).json()).lessons;
      assert.equal(list.find((l: { id: string }) => l.id === "l2").status, status);
    }
    const repeat = await f.write("t1", "/lessons/l2/result", { status });
    assert.equal(repeat.status, 409);
    await repeat.text();
    assert.equal(
      f.database.prepare("SELECT count(*) AS count FROM lesson_occurrences").get()?.count,
      1,
    );
  });
}

for (const user of ["", "s1", "admin", "t2"]) {
  test(`resultado recusa perfil/propriedade: ${user || "sem sessão"}`, async (t) => {
    const f = await fixture(t);
    endLesson(f);
    const response = await f.write(user, "/lessons/l1/result", { status: "completed" });
    assert.equal(response.status, !user ? 401 : user === "t2" ? 404 : 403);
    await response.text();
    assert.equal(
      f.database.prepare("SELECT status FROM lessons WHERE id = 'l1'").get()?.status,
      "scheduled",
    );
  });
}

for (const delta of [-1, 0, 1]) {
  test(`resultado respeita término da aula: ${delta}ms após término`, async (t) => {
    const { registerLessonResult } = await import("../src/lessonWrites.ts");
    const f = await fixture(t);
    const end = Date.parse("2099-11-05T22:00:00.000Z");
    if (delta < 0) {
      assert.throws(
        () =>
          registerLessonResult(f.database, "l1", "t1", { status: "completed" }, () => end + delta),
        /término/,
      );
    } else {
      registerLessonResult(f.database, "l1", "t1", { status: "completed" }, () => end + delta);
      assert.equal(
        f.database.prepare("SELECT status FROM lessons WHERE id = 'l1'").get()?.status,
        "completed",
      );
    }
  });
}

for (const status of ["absence-reported", "cancelled-by-teacher", "completed", "student-absent"]) {
  test(`resultado não sobrescreve ${status}`, async (t) => {
    const f = await fixture(t);
    endLesson(f);
    f.database
      .prepare("UPDATE lessons SET status = ?, absence_type = ? WHERE id = 'l1'")
      .run(status, status === "absence-reported" ? "replacement" : null);
    const response = await f.write("t1", "/lessons/l1/result", { status: "student-absent" });
    assert.equal(response.status, 409);
    await response.text();
    assert.equal(
      f.database.prepare("SELECT status FROM lessons WHERE id = 'l1'").get()?.status,
      status,
    );
  });
}

test("resultado recusa futuro, ID inexistente, corpo adulterado e professor desativado", async (t) => {
  const f = await fixture(t);
  for (const body of [
    {},
    { status: "scheduled" },
    { status: "completed", teacherId: "t2" },
    { status: "completed", reportedAt: "2000-01-01" },
    [],
  ]) {
    const response = await f.write("t1", "/lessons/l1/result", body);
    assert.equal(response.status, 400);
    await response.text();
  }
  const future = await f.write("t1", "/lessons/l1/result", { status: "completed" });
  assert.equal(future.status, 409);
  await future.text();
  const missing = await f.write("t1", "/lessons/missing/result", { status: "completed" });
  assert.equal(missing.status, 404);
  await missing.text();
  f.database.exec("UPDATE users SET active = 0 WHERE id = 't1'");
  const inactive = await f.write("t1", "/lessons/l1/result", { status: "completed" });
  assert.equal(inactive.status, 401);
  await inactive.text();
});

test("resultados concorrentes persistem apenas uma vez após reabertura", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "englishtech-result-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "schedule.sqlite");
  const f = await fixture(t, path);
  endLesson(f);
  const responses = await Promise.all([
    f.write("t1", "/lessons/l1/result", { status: "completed" }),
    f.write("t1", "/lessons/l1/result", { status: "student-absent" }),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  const bodies = await Promise.all(responses.map((r) => r.json()));
  const saved = bodies[responses.findIndex((r) => r.status === 200)].lesson;
  await f.close();
  const reopened = openDatabase(path);
  try {
    assert.equal(
      reopened.prepare("SELECT status FROM lessons WHERE id = 'l1'").get()?.status,
      saved.status,
    );
    assert.equal(
      reopened.prepare("SELECT count(*) AS count FROM lesson_occurrences").get()?.count,
      1,
    );
  } finally {
    reopened.close();
  }
});

test("falha no histórico do resultado desfaz a alteração da aula", async (t) => {
  const { registerLessonResult } = await import("../src/lessonWrites.ts");
  const f = await fixture(t);
  endLesson(f);
  f.database.exec(
    "CREATE TRIGGER reject_result BEFORE INSERT ON lesson_occurrences BEGIN SELECT RAISE(ABORT, 'falha resultado'); END",
  );
  assert.throws(
    () => registerLessonResult(f.database, "l1", "t1", { status: "completed" }),
    /falha resultado/,
  );
  assert.equal(
    f.database.prepare("SELECT status FROM lessons WHERE id = 'l1'").get()?.status,
    "scheduled",
  );
});

function grantReplacement(
  f: Awaited<ReturnType<typeof fixture>>,
  id = "l1",
  status = "absence-reported",
) {
  f.database
    .prepare("UPDATE lessons SET status = ?, absence_type = ? WHERE id = ?")
    .run(status, status === "absence-reported" ? "replacement" : null, id);
}

const replacementStart = "2099-12-01T21:00:00.000Z";

for (const status of ["absence-reported", "cancelled-by-teacher"]) {
  test(`admin agenda reposição de ${status}, preserva duração e original, expõe vínculo aos envolvidos`, async (t) => {
    const f = await fixture(t);
    grantReplacement(f, "l1", status);
    f.database.exec("UPDATE lessons SET ends_at = '2099-11-05T22:30:00.000Z' WHERE id = 'l1'");
    const before = f.database.prepare("SELECT * FROM lessons WHERE id = 'l1'").get();
    const response = await f.write("admin", "/lessons/l1/replacement", {
      startsAt: replacementStart,
    });
    assert.equal(response.status, 201);
    const body = await response.json();
    assert.equal(body.originalLesson.id, "l1");
    assert.equal(body.originalLesson.replacementLessonId, body.lesson.id);
    assert.equal(body.lesson.replacesLessonId, "l1");
    assert.equal(body.lesson.studentId, "s1");
    assert.equal(body.lesson.teacherId, "t1");
    assert.equal(body.lesson.status, "scheduled");
    assert.equal(body.lesson.endsAt, "2099-12-01T22:30:00.000Z");
    assert.deepEqual(f.database.prepare("SELECT * FROM lessons WHERE id = 'l1'").get(), before);
    const link = f.database.prepare("SELECT * FROM lesson_replacements").get();
    assert.equal(link?.scheduled_by, "admin");
    assert.ok(Number.isFinite(Date.parse(String(link?.scheduled_at))));
    for (const user of ["s1", "t1", "admin"]) {
      const list = (await (await f.get(user)).json()).lessons;
      assert.equal(
        list.find((l: { id: string }) => l.id === "l1").replacementLessonId,
        body.lesson.id,
      );
      assert.equal(
        list.find((l: { id: string }) => l.id === body.lesson.id).replacesLessonId,
        "l1",
      );
    }
    const other = (await (await f.get("s2")).json()).lessons;
    assert.equal(
      other.some((l: { id: string }) => l.id === body.lesson.id),
      false,
    );
  });
}

for (const user of ["", "s1", "t1"]) {
  test(`reposições recusam perfil: ${user || "sem sessão"}`, async (t) => {
    const f = await fixture(t);
    grantReplacement(f);
    const response = await f.write(user, "/lessons/l1/replacement", { startsAt: replacementStart });
    assert.equal(response.status, user ? 403 : 401);
    await response.text();
  });
}

for (const [status, absenceType] of [
  ["scheduled", null],
  ["completed", null],
  ["student-absent", null],
  ["absence-reported", "counted"],
]) {
  test(`recusa reposição sem direito: ${status}/${absenceType}`, async (t) => {
    const f = await fixture(t);
    f.database
      .prepare("UPDATE lessons SET status = ?, absence_type = ? WHERE id = 'l1'")
      .run(status!, absenceType!);
    const response = await f.write("admin", "/lessons/l1/replacement", {
      startsAt: replacementStart,
    });
    assert.equal(response.status, 409);
    await response.text();
    assert.equal(
      f.database.prepare("SELECT count(*) AS count FROM lesson_replacements").get()?.count,
      0,
    );
  });
}

test("reposição recusa passado, corpo adulterado, ID inexistente e participante inativo", async (t) => {
  const f = await fixture(t);
  grantReplacement(f);
  for (const body of [
    { startsAt: "2000-01-01T21:00:00.000Z" },
    { startsAt: "inválido" },
    {},
    { startsAt: replacementStart, studentId: "s2" },
    { startsAt: replacementStart, status: "completed" },
  ]) {
    const response = await f.write("admin", "/lessons/l1/replacement", body);
    assert.equal(response.status, 400);
    await response.text();
  }
  const missing = await f.write("admin", "/lessons/missing/replacement", {
    startsAt: replacementStart,
  });
  assert.equal(missing.status, 404);
  await missing.text();
  f.database.exec("UPDATE users SET active = 0 WHERE id = 't1'");
  const inactive = await f.write("admin", "/lessons/l1/replacement", {
    startsAt: replacementStart,
  });
  assert.equal(inactive.status, 400);
  await inactive.text();
});

for (const startsAt of [
  "2099-11-12T20:30:00.000Z",
  "2099-11-12T21:00:00.000Z",
  "2099-11-12T21:30:00.000Z",
]) {
  test(`reposição verifica conflito: ${startsAt}`, async (t) => {
    const f = await fixture(t);
    grantReplacement(f);
    const response = await f.write("admin", "/lessons/l1/replacement", { startsAt });
    assert.equal(response.status, 409);
    await response.text();
    assert.equal(f.database.prepare("SELECT count(*) AS count FROM lessons").get()?.count, 3);
  });
}

test("reposição admite intervalo adjacente e mantém vínculo após editar horário", async (t) => {
  const f = await fixture(t);
  grantReplacement(f);
  const response = await f.write("admin", "/lessons/l1/replacement", {
    startsAt: "2099-11-12T22:00:00.000Z",
  });
  assert.equal(response.status, 201);
  const body = await response.json();
  const edit = await f.write(
    "admin",
    `/lessons/${body.lesson.id}`,
    { startsAt: replacementStart },
    "PUT",
  );
  assert.equal(edit.status, 200);
  assert.equal((await edit.json()).lesson.replacesLessonId, "l1");
});

test("reposição concorrente cria somente um vínculo e persiste após reabrir", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "englishtech-replacement-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "schedule.sqlite");
  const f = await fixture(t, path);
  grantReplacement(f);
  const responses = await Promise.all([
    f.write("admin", "/lessons/l1/replacement", { startsAt: replacementStart }),
    f.write("admin", "/lessons/l1/replacement", { startsAt: replacementStart }),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
  for (const r of responses) {
    await r.text();
  }
  await f.close();
  const reopened = openDatabase(path);
  try {
    assert.equal(
      reopened.prepare("SELECT count(*) AS count FROM lesson_replacements").get()?.count,
      1,
    );
    assert.equal(reopened.prepare("SELECT count(*) AS count FROM lessons").get()?.count, 4);
  } finally {
    reopened.close();
  }
});

test("falha ao salvar vínculo desfaz também a nova aula", async (t) => {
  const { scheduleReplacement } = await import("../src/lessonWrites.ts");
  const f = await fixture(t);
  grantReplacement(f);
  f.database.exec(
    "CREATE TRIGGER reject_replacement BEFORE INSERT ON lesson_replacements BEGIN SELECT RAISE(ABORT, 'falha vínculo'); END",
  );
  assert.throws(
    () => scheduleReplacement(f.database, "l1", "admin", { startsAt: replacementStart }),
    /falha vínculo/,
  );
  assert.equal(f.database.prepare("SELECT count(*) AS count FROM lessons").get()?.count, 3);
  assert.equal(
    f.database.prepare("SELECT count(*) AS count FROM lesson_replacements").get()?.count,
    0,
  );
});

test("reposição pode gerar nova ocorrência sem duplicar a reposição da original", async (t) => {
  const f = await fixture(t);
  grantReplacement(f);
  const first = (
    await (await f.write("admin", "/lessons/l1/replacement", { startsAt: replacementStart })).json()
  ).lesson;
  const absence = await f.write("s1", `/lessons/${first.id}/absence`, {});
  assert.equal(absence.status, 200);
  await absence.text();
  const second = await f.write("admin", `/lessons/${first.id}/replacement`, {
    startsAt: "2099-12-08T21:00:00.000Z",
  });
  assert.equal(second.status, 201);
  const newLesson = (await second.json()).lesson;
  assert.equal(newLesson.replacesLessonId, first.id);
  const duplicateOriginal = await f.write("admin", "/lessons/l1/replacement", {
    startsAt: "2099-12-15T21:00:00.000Z",
  });
  assert.equal(duplicateOriginal.status, 409);
  await duplicateOriginal.text();
});

test("migração 5→6 preserva aulas, usuários, sessões e ocorrências", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "englishtech-migration6-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "schedule.sqlite");
  const f = await fixture(t, path);
  await (await f.write("t1", "/lessons/l1/cancel", {})).text();
  const tables = ["users", "lessons", "sessions", "lesson_occurrences"];
  const before = tables.map((table) =>
    f.database.prepare(`SELECT * FROM ${table} ORDER BY 1`).all(),
  );
  f.database.exec(
    "DROP TABLE notifications; DROP TABLE lesson_replacements; PRAGMA user_version = 5;",
  );
  await f.close();
  const reopened = openDatabase(path);
  try {
    for (const [index, table] of tables.entries()) {
      assert.deepEqual(reopened.prepare(`SELECT * FROM ${table} ORDER BY 1`).all(), before[index]);
    }
    assert.equal(
      reopened.prepare("SELECT count(*) AS count FROM lesson_replacements").get()?.count,
      0,
    );
    assert.equal(reopened.prepare("PRAGMA foreign_key_check").all().length, 0);
  } finally {
    reopened.close();
  }
});
