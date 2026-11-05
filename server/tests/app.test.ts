import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import type { TestContext } from "node:test";

import { createApp } from "../src/app.ts";
import { openDatabase } from "../src/database.ts";

async function startApp(t: TestContext) {
  const database = openDatabase(":memory:");
  const server = createApp(database).listen(0, "127.0.0.1");
  t.after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    if (database.isOpen) {
      database.close();
    }
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  return { database, url: `http://127.0.0.1:${address.port}` };
}

test("GET /health confirma servidor e banco por HTTP real", async (t) => {
  const { url } = await startApp(t);
  const response = await fetch(`${url}/health`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /application\/json/);
  assert.equal(response.headers.get("x-powered-by"), null);
  assert.deepEqual(await response.json(), { status: "ok", database: "connected" });
});

test("rota inexistente retorna JSON 404", async (t) => {
  const { url } = await startApp(t);
  for (const route of ["/missing"]) {
    const response = await fetch(`${url}${route}`);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { message: "Rota não encontrada." });
  }
});

test("JSON malformado retorna 400", async (t) => {
  const { url } = await startApp(t);
  const response = await fetch(`${url}/missing`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalido",
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { message: "JSON inválido." });
});

test("corpo acima do limite retorna 413", async (t) => {
  const { url } = await startApp(t);
  const response = await fetch(`${url}/missing`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value: "a".repeat(110_000) }),
  });
  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { message: "Corpo da requisição muito grande." });
});

test("falha real do banco retorna 500 sem expor detalhes internos", async (t) => {
  const { url, database } = await startApp(t);
  t.mock.method(console, "error", () => {});
  database.close();
  const response = await fetch(`${url}/health`);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { message: "Não foi possível concluir a requisição." });
});
