import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { TestContext } from "node:test";
import { createApp } from "../src/app.ts";
import { openDatabase } from "../src/database.ts";
import { cancelLessonByAdmin } from "../src/lessonWrites.ts";

async function fixture(t: TestContext, file = ":memory:") {
  const db = openDatabase(file);
  const now = Date.now();
  const tokens: Record<string, string> = {};
  for (const [id, role] of [
    ["s", "student"],
    ["t", "teacher"],
    ["a", "admin"],
    ["b", "admin"],
    ["x", "student"],
  ]) {
    db.prepare("INSERT INTO users(id,name,email,password_hash,role) VALUES(?,?,?,'hash',?)").run(
      id!,
      id!,
      `${id}@englishtech.com`,
      role!,
    );
    const token = randomBytes(32).toString("base64url");
    tokens[id!] = token;
    db.prepare("INSERT INTO sessions VALUES(?,?,?,?)").run(
      createHash("sha256").update(token).digest("hex"),
      id!,
      now,
      now + 600_000,
    );
  }

  function add(id: string, remaining = 48 * 3600_000) {
    db.prepare(
      "INSERT INTO lessons(id,student_id,teacher_id,title,starts_at,ends_at) VALUES(?,'s','t','Aula',?,?)",
    ).run(
      id,
      new Date(now + remaining).toISOString(),
      new Date(now + remaining + 3600_000).toISOString(),
    );
  }

  add("l");
  const server = createApp(db).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const close = async () => {
    if (server.listening) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (db.isOpen) {
      db.close();
    }
  };
  t.after(close);
  const request = (actor: string, path: string, body?: unknown) =>
    fetch(`http://127.0.0.1:${address.port}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        ...(actor ? { Authorization: `Bearer ${tokens[actor]}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  return { db, now, add, request, close };
}

const teacher = { reason: "teacher-cancellation" };
const student = { reason: "student-absence" };

test("admin registra motivo docente com autor real, histórico e avisos aos envolvidos", async (t) => {
  const f = await fixture(t);
  const response = await f.request("a", "/lessons/l/admin-cancel", teacher);
  assert.equal(response.status, 200);
  const { lesson } = await response.json();
  assert.equal(lesson.status, "cancelled-by-teacher");
  assert.equal(lesson.absenceType, undefined);
  const event = f.db.prepare("SELECT * FROM lesson_occurrences WHERE lesson_id='l'").get()!;
  assert.equal(event.actor_id, "a");
  assert.equal(event.type, "teacher-cancellation");
  assert.equal(event.absence_type, null);
  const history = await (await f.request("a", "/history?lessonId=l")).json();
  assert.equal(history.events[0].actorId, "a");
  const recipients = f.db
    .prepare("SELECT recipient_id,title FROM notifications ORDER BY recipient_id")
    .all();
  assert.deepEqual(
    recipients.map((r) => r.recipient_id),
    ["b", "s", "t"],
  );
  assert.match(String(recipients[0]!.title), /administrativo/);
  assert.equal((await f.request("b", "/lessons/l/admin-cancel", teacher)).status, 409);
  assert.equal(f.db.prepare("SELECT count(*) n FROM lesson_occurrences").get()!.n, 1);
  assert.equal(f.db.prepare("SELECT count(*) n FROM notifications").get()!.n, 3);
});

test("admin informa ausência em nome do aluno sem atribuir-lhe falsamente a autoria", async (t) => {
  const f = await fixture(t);
  f.add("late", 3600_000);
  const early = await (await f.request("a", "/lessons/l/admin-cancel", student)).json();
  assert.equal(early.lesson.absenceType, "replacement");
  const late = await (await f.request("a", "/lessons/late/admin-cancel", student)).json();
  assert.equal(late.lesson.absenceType, "counted");
  for (const row of f.db.prepare("SELECT * FROM lesson_occurrences").all()) {
    assert.equal(row.actor_id, "a");
    assert.equal(row.type, "student-absence");
  }
  const notices = await (await f.request("s", "/notifications")).json();
  assert.equal(notices.notifications.length, 2);
});

test("regra administrativa de 24h usa relógio do servidor e fronteira exata", async (t) => {
  const f = await fixture(t);
  for (const [id, remaining, expected] of [
    ["before", 86400_001, "replacement"],
    ["exact", 86400_000, "replacement"],
    ["after", 86399_999, "counted"],
  ] as const) {
    f.add(id, remaining);
    cancelLessonByAdmin(f.db, id, "a", student, () => f.now);
    assert.equal(
      f.db.prepare("SELECT absence_type FROM lessons WHERE id=?").get(id)!.absence_type,
      expected,
    );
  }
});

test("rota exige admin ativo, valida motivo/corpo e não aceita classificação ou autor enviados", async (t) => {
  const f = await fixture(t);
  for (const actor of ["", "s", "t", "x"]) {
    assert.equal(
      (await f.request(actor, "/lessons/l/admin-cancel", teacher)).status,
      actor ? 403 : 401,
    );
  }
  for (const body of [
    null,
    [],
    {},
    { reason: "other" },
    { ...student, absenceType: "replacement" },
    { ...teacher, actorId: "t" },
    { ...student, reportedAt: "2000-01-01T00:00:00.000Z" },
  ]) {
    assert.equal((await f.request("a", "/lessons/l/admin-cancel", body)).status, 400);
  }
  assert.equal((await f.request("a", "/lessons/missing/admin-cancel", teacher)).status, 404);
  f.db.exec("UPDATE users SET active=0 WHERE id='a'");
  assert.equal((await f.request("a", "/lessons/l/admin-cancel", teacher)).status, 401);
  assert.throws(() => cancelLessonByAdmin(f.db, "l", "s", teacher), /administrador ativo/);
  assert.equal(f.db.prepare("SELECT status FROM lessons WHERE id='l'").get()!.status, "scheduled");
});

test("aula iniciada, encerrada ou com ocorrência não pode ser sobrescrita", async (t) => {
  const f = await fixture(t);
  f.add("started", -1800_000);
  f.add("past", -7200_000);
  f.add("result");
  f.add("absence");
  f.db.exec(
    "UPDATE lessons SET status='completed' WHERE id='result'; UPDATE lessons SET status='absence-reported',absence_type='counted' WHERE id='absence'",
  );
  for (const id of ["started", "past", "result", "absence"]) {
    assert.equal((await f.request("a", `/lessons/${id}/admin-cancel`, student)).status, 409);
  }
  assert.equal(f.db.prepare("SELECT count(*) n FROM lesson_occurrences").get()!.n, 0);
});

test("falha ao gravar aviso desfaz status e histórico do cancelamento administrativo", async (t) => {
  const f = await fixture(t);
  f.db.exec(
    "CREATE TRIGGER fail_admin_notice BEFORE INSERT ON notifications BEGIN SELECT RAISE(ABORT,'test admin notice'); END",
  );
  assert.equal((await f.request("a", "/lessons/l/admin-cancel", teacher)).status, 500);
  assert.equal(f.db.prepare("SELECT status FROM lessons WHERE id='l'").get()!.status, "scheduled");
  assert.equal(f.db.prepare("SELECT count(*) n FROM lesson_occurrences").get()!.n, 0);
  assert.equal(f.db.prepare("SELECT count(*) n FROM notifications").get()!.n, 0);
});

test("concorrência entre admin e aluno confirma uma única ocorrência", async (t) => {
  const f = await fixture(t);
  const responses = await Promise.all([
    f.request("a", "/lessons/l/admin-cancel", teacher),
    f.request("s", "/lessons/l/absence", {}),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  assert.equal(f.db.prepare("SELECT count(*) n FROM lesson_occurrences").get()!.n, 1);
  assert.equal(f.db.prepare("SELECT count(*) n FROM notifications").get()!.n, 3);
});

test("cancelamento de reposição preserva vínculo original e persiste com avisos após reabrir", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "englishtech-admin-cancel-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "test.sqlite");
  const f = await fixture(t, file);
  f.add("replacement", 72 * 3600_000);
  f.db.exec("UPDATE lessons SET status='cancelled-by-teacher' WHERE id='l'");
  f.db
    .prepare("INSERT INTO lesson_replacements VALUES('l','replacement','a',?)")
    .run(new Date(f.now).toISOString());
  const response = await f.request("a", "/lessons/replacement/admin-cancel", teacher);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).lesson.replacesLessonId, "l");
  await f.close();
  const reopened = openDatabase(file);
  try {
    assert.equal(
      reopened.prepare("SELECT status FROM lessons WHERE id='replacement'").get()!.status,
      "cancelled-by-teacher",
    );
    assert.equal(
      reopened
        .prepare(
          "SELECT replacement_lesson_id FROM lesson_replacements WHERE original_lesson_id='l'",
        )
        .get()!.replacement_lesson_id,
      "replacement",
    );
    assert.equal(reopened.prepare("SELECT actor_id FROM lesson_occurrences").get()!.actor_id, "a");
    assert.equal(reopened.prepare("SELECT count(*) n FROM notifications").get()!.n, 3);
  } finally {
    reopened.close();
  }
});
