import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { TestContext } from "node:test";

import { createApp } from "../src/app.ts";
import { openDatabase } from "../src/database.ts";
import { demoPassword, demoUsers, seedDemoUsers } from "../src/demoUsers.ts";
import { hashPassword, verifyPassword } from "../src/passwords.ts";

const hashes = await Promise.all(demoUsers.map(() => hashPassword(demoPassword)));

async function startApp(t: TestContext, path = ":memory:", populate = true) {
  const database = openDatabase(path);
  if (populate) {
    for (const [index, user] of demoUsers.entries()) {
      database
        .prepare(
          `
        INSERT OR IGNORE INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)
      `,
        )
        .run(user.id, user.name, user.email, hashes[index], user.role);
    }
  }
  const server = createApp(database).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const close = async () => {
    if (server.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
    if (database.isOpen) {
      database.close();
    }
  };
  t.after(close);
  const url = `http://127.0.0.1:${address.port}`;
  const login = (email: string = demoUsers[0].email, password: string = demoPassword, extra = {}) =>
    fetch(`${url}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, ...extra }),
    });

  return { database, url, login, close };
}

function bearer(token: string) {
  return { Authorization: `Bearer ${token}` };
}

test("senha usa salt aleatório e verificação correta, inclusive caracteres especiais", async () => {
  const password = "Senha com ç e espaços!";
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  assert.notEqual(first, second);
  assert.equal(first.includes(password), false);
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword("senha errada", first), false);
  assert.equal(await verifyPassword(password, "hash-invalido"), false);
});

for (const user of demoUsers) {
  test(`login e /me identificam perfil ${user.role} sem expor hashes`, async (t) => {
    const { database, url, login } = await startApp(t);
    const response = await login(`  ${user.email.toUpperCase()}  `);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const result = await response.json();
    assert.equal(result.user.id, user.id);
    assert.equal(result.user.role, user.role);
    assert.equal(result.user.active, true);
    assert.match(result.token, /^[A-Za-z0-9_-]{43}$/);
    assert.ok(Math.abs(Date.parse(result.expiresAt) - Date.now() - 8 * 60 * 60 * 1000) < 3000);
    assert.equal(JSON.stringify(result).includes("password"), false);
    const stored = database.prepare("SELECT token_hash FROM sessions").get();
    assert.equal(stored?.token_hash, createHash("sha256").update(result.token).digest("hex"));
    assert.notEqual(stored?.token_hash, result.token);
    const me = await fetch(`${url}/auth/me`, { headers: bearer(result.token) });
    assert.equal(me.status, 200);
    assert.deepEqual(await me.json(), { user: result.user });
  });
}

test("senha errada, usuário inexistente e desativado retornam o mesmo erro", async (t) => {
  const { database, login } = await startApp(t);
  for (const [email, password] of [
    [demoUsers[0].email, "errada"],
    ["inexistente@example.test", demoPassword],
  ]) {
    const response = await login(email, password);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { message: "E-mail ou senha inválidos." });
  }
  database.prepare("UPDATE users SET active = 0 WHERE id = ?").run(demoUsers[0].id);
  const inactive = await login();
  assert.equal(inactive.status, 401);
  assert.deepEqual(await inactive.json(), { message: "E-mail ou senha inválidos." });
  assert.equal(database.prepare("SELECT count(*) AS count FROM sessions").get()?.count, 0);
});

test("rejeita formatos inválidos sem criar sessão", async (t) => {
  const { database, url } = await startApp(t);
  for (const body of [
    null,
    [],
    {},
    { email: 1, password: "a" },
    { email: "a", password: {} },
    { email: "", password: "a" },
    { email: "a", password: "x".repeat(513) },
  ]) {
    const response = await fetch(`${url}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 400);
    await response.text();
  }
  assert.equal(database.prepare("SELECT count(*) AS count FROM sessions").get()?.count, 0);
});

test("sem token, token inválido ou esquema incorreto não permitem acesso", async (t) => {
  const { url } = await startApp(t);
  for (const authorization of ["", "Bearer invalido", `Bearer ${"a".repeat(43)}`, "Basic abc"]) {
    const response = await fetch(`${url}/auth/me`, { headers: { Authorization: authorization } });
    assert.equal(response.status, 401);
    await response.text();
  }
  const users = await fetch(`${url}/users`);
  assert.equal(users.status, 401);
  await users.text();
});

for (const user of demoUsers) {
  test(`/users aplica permissão do perfil ${user.role} no servidor`, async (t) => {
    const { url, login } = await startApp(t);
    const result = await (await login(user.email, demoPassword, { role: "admin" })).json();
    const response = await fetch(`${url}/users`, { headers: bearer(result.token) });
    assert.equal(response.status, user.role === "admin" ? 200 : 403);
    const body = await response.json();
    if (user.role === "admin") {
      assert.equal(body.users.length, 3);
      assert.equal(JSON.stringify(body).includes("password"), false);
      assert.equal(response.headers.get("cache-control"), "no-store");
    }
  });
}

test("logout revoga a sessão atual e preserva outra sessão do mesmo usuário", async (t) => {
  const { url, login } = await startApp(t);
  const first = await (await login()).json();
  const second = await (await login()).json();
  assert.notEqual(first.token, second.token);
  const logout = await fetch(`${url}/auth/logout`, {
    method: "POST",
    headers: bearer(first.token),
  });
  assert.equal(logout.status, 204);
  const invalidated = await fetch(`${url}/auth/me`, { headers: bearer(first.token) });
  assert.equal(invalidated.status, 401);
  await invalidated.text();
  const stillValid = await fetch(`${url}/auth/me`, { headers: bearer(second.token) });
  assert.equal(stillValid.status, 200);
  await stillValid.text();
});

test("sessão expirada é rejeitada e removida do banco", async (t) => {
  const { database, url, login } = await startApp(t);
  const result = await (await login()).json();
  database
    .prepare("UPDATE sessions SET created_at = ?, expires_at = ?")
    .run(Date.now() - 10000, Date.now() - 1);
  const response = await fetch(`${url}/auth/me`, { headers: bearer(result.token) });
  assert.equal(response.status, 401);
  await response.text();
  assert.equal(database.prepare("SELECT count(*) AS count FROM sessions").get()?.count, 0);
});

test("desativação invalida acesso e mudança de perfil atualiza permissão imediatamente", async (t) => {
  const { database, url, login } = await startApp(t);
  const admin = await (await login(demoUsers[2].email)).json();
  database.prepare("UPDATE users SET role = 'student' WHERE id = ?").run(demoUsers[2].id);
  const denied = await fetch(`${url}/users`, { headers: bearer(admin.token) });
  assert.equal(denied.status, 403);
  await denied.text();
  database.prepare("UPDATE users SET active = 0 WHERE id = ?").run(demoUsers[2].id);
  const inactive = await fetch(`${url}/auth/me`, { headers: bearer(admin.token) });
  assert.equal(inactive.status, 401);
  await inactive.text();
});

test("limita tentativas de login por IP", async (t) => {
  const { url } = await startApp(t);
  for (let index = 0; index < 11; index++) {
    const response = await fetch(`${url}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(response.status, index < 10 ? 400 : 429);
    if (index === 10) {
      assert.ok(Number(response.headers.get("retry-after")) > 0);
    }
    await response.text();
  }
});

test("seed é idempotente e não redefine senha, perfil nem acesso existentes", async (t) => {
  const { database } = await startApp(t, ":memory:", false);
  assert.equal(await seedDemoUsers(database), 3);
  const originalHash = database
    .prepare("SELECT password_hash FROM users WHERE id = ?")
    .get(demoUsers[0].id)?.password_hash;
  assert.notEqual(originalHash, demoPassword);
  assert.equal(await verifyPassword(demoPassword, String(originalHash)), true);
  database
    .prepare("UPDATE users SET active = 0, name = 'Nome preservado' WHERE id = ?")
    .run(demoUsers[0].id);
  assert.equal(await seedDemoUsers(database), 0);
  const preserved = database
    .prepare("SELECT password_hash, active, name FROM users WHERE id = ?")
    .get(demoUsers[0].id);
  assert.equal(preserved?.password_hash, originalHash);
  assert.equal(preserved?.active, 0);
  assert.equal(preserved?.name, "Nome preservado");
});

test("sessão continua válida após reiniciar a API com o mesmo banco", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "englishtech-session-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "schedule.sqlite");
  const first = await startApp(t, path);
  const result = await (await first.login()).json();
  await first.close();
  const second = await startApp(t, path, false);
  const response = await fetch(`${second.url}/auth/me`, { headers: bearer(result.token) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).user.id, demoUsers[0].id);
  await second.close();
});

test("entradas corretas repetidas não bloqueiam alternância de perfis na beta", async (t) => {
  const { login } = await startApp(t);
  for (let index = 0; index < 12; index++) {
    const response = await login(demoUsers[index % demoUsers.length].email);
    assert.equal(response.status, 200);
    await response.text();
  }
});

test("entrada correta não apaga falhas anteriores do limite por IP", async (t) => {
  const { url, login } = await startApp(t);
  for (let index = 0; index < 9; index++) {
    const response = await fetch(`${url}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(response.status, 400);
    await response.text();
  }
  const success = await login();
  assert.equal(success.status, 200);
  await success.text();
  const failed = await fetch(`${url}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(failed.status, 400);
  await failed.text();
  assert.equal((await login()).status, 429);
});
