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
import { hashPassword, verifyPassword } from "../src/passwords.ts";

const hash = await hashPassword("123456");

async function fixture(t: TestContext, path = ":memory:") {
  const db = openDatabase(path);
  for (const [id, role] of [
    ["a", "admin"],
    ["b", "admin"],
    ["s", "student"],
    ["t", "teacher"],
  ]) {
    db.prepare("INSERT INTO users(id,name,email,role,password_hash) VALUES(?,?,?,?,?)").run(
      id!,
      id!,
      `${id}@englishtech.com`,
      role!,
      hash,
    );
  }
  db.prepare(
    "INSERT INTO lessons(id,student_id,teacher_id,title,starts_at,ends_at,status,absence_type) VALUES('l','s','t','Teste','2099-01-01T10:00:00.000Z','2099-01-01T11:00:00.000Z','absence-reported','replacement')",
  ).run();
  db.prepare(
    "INSERT INTO lesson_occurrences(id,lesson_id,actor_id,type,absence_type,reported_at,starts_at) VALUES('o','l','s','student-absence','replacement','2098-12-01T10:00:00.000Z','2099-01-01T10:00:00.000Z')",
  ).run();
  const tokens: Record<string, string> = {};
  for (const id of ["a", "b", "s", "t"]) {
    const token = randomBytes(32).toString("base64url");
    tokens[id] = token;
    db.prepare(
      "INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)",
    ).run(createHash("sha256").update(token).digest("hex"), id, Date.now(), Date.now() + 600_000);
  }
  const server = createApp(db).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}`;
  const close = async () => {
    if (server.listening) {
      await new Promise<void>((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve())),
      );
    }
    if (db.isOpen) {
      db.close();
    }
  };
  t.after(close);
  const request = (path: string, method = "GET", body?: unknown, actor: string | null = "a") =>
    fetch(url + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(actor ? { Authorization: `Bearer ${tokens[actor] ?? actor}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

  return { db, request, close, tokens };
}

const input = {
  name: "Nova Pessoa",
  email: "nova@englishtech.com",
  role: "student",
  password: "123456",
};

test("gestão exige admin e não permite alterar administradores, promover perfil ou excluir pessoa", async (t) => {
  const { request } = await fixture(t);
  for (const actor of [null, "s", "t"]) {
    for (const [path, method, body] of [
      ["/users", "POST", input],
      ["/users/s", "PATCH", { name: "Teste", email: "teste@englishtech.com" }],
      ["/users/s/active", "PATCH", { active: false }],
      ["/users/s/password", "POST", { password: "123456" }],
    ] as const) {
      assert.equal((await request(path, method, body, actor)).status, actor ? 403 : 401);
    }
  }
  for (const id of ["a", "b"]) {
    assert.equal(
      (await request(`/users/${id}`, "PATCH", { name: "Teste", email: "teste@englishtech.com" }))
        .status,
      403,
    );
    assert.equal((await request(`/users/${id}/active`, "PATCH", { active: false })).status, 403);
    assert.equal(
      (await request(`/users/${id}/password`, "POST", { password: "123456" })).status,
      403,
    );
  }
  assert.equal((await request("/users", "POST", { ...input, role: "admin" })).status, 400);
  assert.equal((await request("/users/s", "DELETE")).status, 404);
});

test("cadastro normaliza nome/e-mail, guarda hash e permite login sem expor senha", async (t) => {
  const { db, request } = await fixture(t);
  for (const role of ["student", "teacher"]) {
    const result = await request("/users", "POST", {
      ...input,
      role,
      name: "  Nova Pessoa  ",
      email: `  NOVA.${role}@ENGLISHTECH.COM  `,
    });
    assert.equal(result.status, 201);
    const { user } = await result.json();
    assert.equal(user.name, "Nova Pessoa");
    assert.equal(user.active, true);
    assert.equal(user.email, `nova.${role}@englishtech.com`);
    assert.equal(user.role, role);
    assert.equal(JSON.stringify(user).includes("password"), false);
    const stored = db.prepare("SELECT password_hash FROM users WHERE id=?").get(user.id)!;
    assert.equal(await verifyPassword("123456", String(stored.password_hash)), true);
    assert.notEqual(stored.password_hash, "123456");
    assert.equal(
      (await request("/auth/login", "POST", { email: user.email, password: "123456" }, null))
        .status,
      200,
    );
  }
  const listing = await (await request("/users")).json();
  assert.equal(listing.users.length, 6);
  assert.equal(JSON.stringify(listing).includes("password"), false);
  assert.equal(
    (await request("/users", "POST", { ...input, email: "NOVA.STUDENT@englishtech.com" })).status,
    409,
  );
});

test("edição preserva perfil/vínculos e revoga sessões quando muda o e-mail, com rollback em conflito", async (t) => {
  const { db, request } = await fixture(t);
  assert.equal(
    (
      await request("/users/s", "PATCH", {
        name: "Marcell Atualizado",
        email: "novo@englishtech.com",
      })
    ).status,
    200,
  );
  assert.equal(db.prepare("SELECT role FROM users WHERE id='s'").get()!.role, "student");
  assert.equal(db.prepare("SELECT student_id FROM lessons WHERE id='l'").get()!.student_id, "s");
  assert.equal((await request("/auth/me", "GET", undefined, "s")).status, 401);
  assert.equal(
    (await request("/users/t", "PATCH", { name: "Não salvar", email: "NOVO@englishtech.com" }))
      .status,
    409,
  );
  assert.equal(db.prepare("SELECT name FROM users WHERE id='t'").get()!.name, "t");
  assert.equal((await request("/auth/me", "GET", undefined, "t")).status, 200);
  assert.equal(
    (
      await request("/users/s", "PATCH", {
        name: "Nome",
        email: "s@englishtech.com",
        role: "teacher",
      })
    ).status,
    400,
  );
  assert.equal(
    (await request("/users/missing", "PATCH", { name: "Nome", email: "n@englishtech.com" })).status,
    404,
  );
});

test("desativar encerra sessões; reativar preserva senha, aulas e não ressuscita token", async (t) => {
  const { db, request } = await fixture(t);
  assert.equal((await request("/users/s/active", "PATCH", { active: false })).status, 200);
  assert.equal(db.prepare("SELECT count(*) n FROM sessions WHERE user_id='s'").get()!.n, 0);
  assert.equal((await request("/auth/me", "GET", undefined, "s")).status, 401);
  assert.equal(
    (await request("/auth/login", "POST", { email: "s@englishtech.com", password: "123456" }, null))
      .status,
    401,
  );
  assert.equal((await request("/users/s/active", "PATCH", { active: true })).status, 200);
  assert.equal((await request("/auth/me", "GET", undefined, "s")).status, 401);
  assert.equal(
    (await request("/auth/login", "POST", { email: "s@englishtech.com", password: "123456" }, null))
      .status,
    200,
  );
  assert.equal(db.prepare("SELECT count(*) n FROM lessons").get()!.n, 1);
  assert.equal(db.prepare("SELECT count(*) n FROM lesson_occurrences").get()!.n, 1);
});

test("redefinição invalida todos os tokens, aceita senha padrão e não reativa conta", async (t) => {
  const { db, request } = await fixture(t);
  const result = await request("/users/s/password", "POST", { password: "outra123" });
  assert.equal(result.status, 204);
  assert.equal((await request("/auth/me", "GET", undefined, "s")).status, 401);
  assert.equal(
    (await request("/auth/login", "POST", { email: "s@englishtech.com", password: "123456" }, null))
      .status,
    401,
  );
  assert.equal(
    (
      await request(
        "/auth/login",
        "POST",
        { email: "s@englishtech.com", password: "outra123" },
        null,
      )
    ).status,
    200,
  );
  await request("/users/s/active", "PATCH", { active: false });
  assert.equal((await request("/users/s/password", "POST", { password: "123456" })).status, 204);
  assert.equal(db.prepare("SELECT active FROM users WHERE id='s'").get()!.active, 0);
  assert.equal(
    await verifyPassword(
      "123456",
      String(db.prepare("SELECT password_hash FROM users WHERE id='s'").get()!.password_hash),
    ),
    true,
  );
});

test("corpos inválidos, e-mail repetido e campos extras não modificam o banco", async (t) => {
  const { db, request } = await fixture(t);
  for (const body of [
    null,
    [],
    {},
    { ...input, name: " " },
    { ...input, email: "sem-email" },
    { ...input, password: "123" },
    { ...input, role: "wrong" },
    { ...input, active: true },
  ]) {
    assert.equal((await request("/users", "POST", body)).status, 400);
  }
  for (const active of [null, "false", 0]) {
    assert.equal((await request("/users/s/active", "PATCH", { active })).status, 400);
  }
  assert.equal((await request("/users/s/password", "POST", { password: "" })).status, 400);
  assert.equal(
    (await request("/users", "POST", { ...input, email: "a@englishtech.com" })).status,
    409,
  );
  assert.equal(db.prepare("SELECT count(*) n FROM users").get()!.n, 4);
});

test("alteração e revogação são atômicas mesmo se apagar sessões falhar", async (t) => {
  const { db, request } = await fixture(t);
  db.exec(
    "CREATE TRIGGER fail_revoke BEFORE DELETE ON sessions BEGIN SELECT RAISE(ABORT,'test revoke failure'); END",
  );
  assert.equal((await request("/users/s/active", "PATCH", { active: false })).status, 500);
  assert.equal(db.prepare("SELECT active FROM users WHERE id='s'").get()!.active, 1);
  assert.equal((await request("/users/s/password", "POST", { password: "outra123" })).status, 500);
  assert.equal(
    db.prepare("SELECT password_hash FROM users WHERE id='s'").get()!.password_hash,
    hash,
  );
});

test("cadastro/edição/acesso persistem ao reabrir SQLite e preservam aulas", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "englishtech-people-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "test.sqlite");
  const { request, close } = await fixture(t, file);
  const { user } = await (await request("/users", "POST", input)).json();
  await request(`/users/${user.id}`, "PATCH", {
    name: "Nome salvo",
    email: "salvo@englishtech.com",
  });
  await request(`/users/${user.id}/active`, "PATCH", { active: false });
  await close();
  const reopened = openDatabase(file);
  try {
    const row = reopened.prepare("SELECT * FROM users WHERE id=?").get(user.id)!;
    assert.equal(row.name, "Nome salvo");
    assert.equal(row.active, 0);
    assert.equal(await verifyPassword("123456", String(row.password_hash)), true);
    assert.equal(reopened.prepare("SELECT count(*) n FROM lessons").get()!.n, 1);
    assert.equal(reopened.prepare("SELECT count(*) n FROM lesson_occurrences").get()!.n, 1);
  } finally {
    reopened.close();
  }
});
