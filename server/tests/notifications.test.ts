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
  for (const [id, role] of [
    ["s", "student"],
    ["t", "teacher"],
    ["a", "admin"],
    ["b", "admin"],
    ["other", "student"],
  ]) {
    db.prepare("INSERT INTO users(id,name,email,password_hash,role) VALUES(?,?,?,'hash',?)").run(
      id!,
      id!,
      `${id}@example.test`,
      role!,
    );
    tokens[id!] = randomBytes(32).toString("base64url");
    db.prepare("INSERT INTO sessions VALUES(?,?,?,?)").run(
      createHash("sha256").update(tokens[id!]!).digest("hex"),
      id!,
      Date.now(),
      Date.now() + 60000,
    );
  }
  for (const id of ["absence", "cancel", "result"]) {
    db.prepare(
      "INSERT INTO lessons(id,student_id,teacher_id,title,starts_at,ends_at) VALUES(?,'s','t','Aula',?,?)",
    ).run(
      id,
      id === "result" ? "2000-01-01T21:00:00.000Z" : "2099-11-05T21:00:00.000Z",
      id === "result" ? "2000-01-01T22:00:00.000Z" : "2099-11-05T22:00:00.000Z",
    );
  }
  const server = createApp(db).listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  t.after(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    db.close();
  });

  return {
    db,
    request: (user: string, path: string, body?: unknown, method?: string) =>
      fetch(`http://127.0.0.1:${addr.port}${path}`, {
        method: method ?? (body === undefined ? "GET" : "POST"),
        headers: {
          "Content-Type": "application/json",
          ...(user ? { Authorization: `Bearer ${tokens[user]}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
  };
}

test("avisos por ocorrência são transacionais, destinados aos envolvidos e não duplicam", async (t) => {
  const f = await fixture(t);
  for (const [user, path, body] of [
    ["s", "/lessons/absence/absence", {}],
    ["t", "/lessons/cancel/cancel", {}],
    ["t", "/lessons/result/result", { status: "completed" }],
    ["a", "/lessons/absence/replacement", { startsAt: "2099-12-01T21:00:00.000Z" }],
  ] as const) {
    const r = await f.request(user, path, body);
    assert.ok([200, 201].includes(r.status));
    await r.text();
  }
  assert.equal(f.db.prepare("SELECT count(*) total FROM notifications").get()?.total, 12);
  const other = await (await f.request("other", "/notifications")).json();
  assert.equal(other.notifications.length, 0);
  const teacher = await (await f.request("t", "/notifications")).json();
  assert.equal(teacher.notifications.length, 2);
  const repeat = await f.request("s", "/lessons/absence/absence", {});
  assert.equal(repeat.status, 409);
  await repeat.text();
  assert.equal(f.db.prepare("SELECT count(*) total FROM notifications").get()?.total, 12);
});

test("leitura pertence ao destinatário, é repetível e não afeta outro usuário", async (t) => {
  const f = await fixture(t);
  await (await f.request("s", "/lessons/absence/absence", {})).text();
  const page = await (await f.request("t", "/notifications")).json();
  assert.equal(page.unreadCount, 1);
  const id = page.notifications[0].id;
  const denied = await f.request("a", `/notifications/${id}/read`, {});
  assert.equal(denied.status, 404);
  await denied.text();
  const first = await (await f.request("t", `/notifications/${id}/read`, {})).json();
  const second = await (await f.request("t", `/notifications/${id}/read`, {})).json();
  assert.equal(first.readAt, second.readAt);
  assert.equal((await (await f.request("t", "/notifications")).json()).unreadCount, 0);
  assert.equal((await (await f.request("a", "/notifications")).json()).unreadCount, 1);
  assert.equal((await f.request("", "/notifications")).status, 401);
});

test("falha de aviso desfaz ocorrência e não notifica contas inativas", async (t) => {
  const f = await fixture(t);
  f.db.exec(
    "CREATE TRIGGER fail_notice BEFORE INSERT ON notifications BEGIN SELECT RAISE(ABORT,'falha aviso'); END",
  );
  const fail = await f.request("s", "/lessons/absence/absence", {});
  assert.equal(fail.status, 500);
  await fail.text();
  assert.equal(
    f.db.prepare("SELECT status FROM lessons WHERE id='absence'").get()?.status,
    "scheduled",
  );
  assert.equal(f.db.prepare("SELECT count(*) total FROM lesson_occurrences").get()?.total, 0);
  f.db.exec("DROP TRIGGER fail_notice;UPDATE users SET active=0 WHERE id='b'");
  await (await f.request("s", "/lessons/absence/absence", {})).text();
  assert.equal(f.db.prepare("SELECT count(*) total FROM notifications").get()?.total, 2);
});

const firstSchedule = "2099-12-10T21:00:00.000Z";
const secondSchedule = "2099-12-11T21:00:00.000Z";

async function createScheduled(f: Awaited<ReturnType<typeof fixture>>) {
  const response = await f.request("a", "/lessons", {
    studentId: "s",
    teacherId: "t",
    startsAt: firstSchedule,
  });
  assert.equal(response.status, 201);

  return (await response.json()).lesson.id as string;
}

test("cadastro avisa participantes/outros admins ativos e preserva horário como snapshot", async (t) => {
  const f = await fixture(t);
  const id = await createScheduled(f);
  const rows = f.db.prepare("SELECT * FROM notifications ORDER BY recipient_id").all();
  assert.deepEqual(
    rows.map((r) => r.recipient_id),
    ["b", "s", "t"],
  );
  assert.equal(rows[0]!.lesson_id, id);
  assert.equal(rows[0]!.lesson_starts_at, firstSchedule);
  assert.equal(rows[0]!.lesson_ends_at, "2099-12-10T22:00:00.000Z");
  assert.equal(rows[0]!.previous_starts_at, null);
  const page = await (await f.request("s", "/notifications")).json();
  assert.equal(page.notifications[0].title, "Nova aula agendada");
  assert.equal(page.notifications[0].endsAt, "2099-12-10T22:00:00.000Z");
  assert.equal((await (await f.request("other", "/notifications")).json()).unreadCount, 0);
});

test("edição avisa mudança real com antes/depois, não duplica ao repetir e permite voltar ao horário antigo", async (t) => {
  const f = await fixture(t);
  const id = await createScheduled(f);
  const edit = (startsAt: string) => f.request("a", `/lessons/${id}`, { startsAt }, "PUT");
  assert.equal((await edit(firstSchedule)).status, 200);
  assert.equal(f.db.prepare("SELECT count(*) n FROM notifications").get()!.n, 3);
  assert.equal((await edit(secondSchedule)).status, 200);
  const updated = f.db
    .prepare(
      "SELECT * FROM notifications WHERE recipient_id='s' AND previous_starts_at IS NOT NULL",
    )
    .get()!;
  assert.equal(updated.previous_starts_at, firstSchedule);
  assert.equal(updated.previous_ends_at, "2099-12-10T22:00:00.000Z");
  assert.equal(updated.lesson_starts_at, secondSchedule);
  assert.equal(updated.lesson_ends_at, "2099-12-11T22:00:00.000Z");
  assert.equal((await edit(secondSchedule)).status, 200);
  assert.equal(f.db.prepare("SELECT count(*) n FROM notifications").get()!.n, 6);
  assert.equal((await edit(firstSchedule)).status, 200);
  assert.equal((await edit(secondSchedule)).status, 200);
  assert.equal(f.db.prepare("SELECT count(*) n FROM notifications").get()!.n, 12);
  assert.deepEqual(
    f.db.prepare("SELECT * FROM notifications WHERE id=?").get(updated.id!),
    updated,
  );
});

test("falha de aviso desfaz cadastro ou edição e mantém avisos anteriores", async (t) => {
  const f = await fixture(t);
  const id = await createScheduled(f);
  f.db.exec(
    "CREATE TRIGGER fail_schedule_notice BEFORE INSERT ON notifications BEGIN SELECT RAISE(ABORT,'test schedule notice'); END",
  );
  assert.equal(
    (await f.request("a", `/lessons/${id}`, { startsAt: secondSchedule }, "PUT")).status,
    500,
  );
  assert.equal(
    f.db.prepare("SELECT starts_at FROM lessons WHERE id=?").get(id)!.starts_at,
    firstSchedule,
  );
  assert.equal(
    (await f.request("a", "/lessons", { studentId: "s", teacherId: "t", startsAt: secondSchedule }))
      .status,
    500,
  );
  assert.equal(f.db.prepare("SELECT count(*) n FROM lessons").get()!.n, 4);
  assert.equal(f.db.prepare("SELECT count(*) n FROM notifications").get()!.n, 3);
});

test("repetição concorrente de cadastro/edição não duplica avisos de um mesmo horário", async (t) => {
  const f = await fixture(t);
  const input = { studentId: "s", teacherId: "t", startsAt: firstSchedule };
  const created = await Promise.all([
    f.request("a", "/lessons", input),
    f.request("b", "/lessons", input),
  ]);
  assert.deepEqual(created.map((r) => r.status).sort(), [201, 409]);
  const id = (await created.find((r) => r.status === 201)!.json()).lesson.id;
  assert.equal(f.db.prepare("SELECT count(*) n FROM notifications").get()!.n, 3);
  const edits = await Promise.all([
    f.request("a", `/lessons/${id}`, { startsAt: secondSchedule }, "PUT"),
    f.request("b", `/lessons/${id}`, { startsAt: secondSchedule }, "PUT"),
  ]);
  assert.deepEqual(
    edits.map((r) => r.status),
    [200, 200],
  );
  assert.equal(f.db.prepare("SELECT count(*) n FROM notifications").get()!.n, 6);
});

test("pedidos inválidos/conflitantes não avisam e autor não pode ser forjado", async (t) => {
  const f = await fixture(t);
  const id = await createScheduled(f);
  assert.equal(
    (await f.request("s", "/lessons", { studentId: "s", teacherId: "t", startsAt: secondSchedule }))
      .status,
    403,
  );
  assert.equal(
    (await f.request("a", `/lessons/${id}`, { startsAt: secondSchedule, actorId: "t" }, "PUT"))
      .status,
    400,
  );
  assert.equal(
    (await f.request("a", `/lessons/${id}`, { startsAt: "2099-11-05T21:00:00.000Z" }, "PUT"))
      .status,
    409,
  );
  assert.equal(f.db.prepare("SELECT count(*) n FROM notifications").get()!.n, 3);
  f.db.exec("UPDATE users SET active=0 WHERE id='b'");
  assert.equal(
    (await f.request("a", `/lessons/${id}`, { startsAt: secondSchedule }, "PUT")).status,
    200,
  );
  assert.equal(
    f.db.prepare("SELECT count(*) n FROM notifications WHERE previous_starts_at IS NOT NULL").get()!
      .n,
    2,
  );
});
