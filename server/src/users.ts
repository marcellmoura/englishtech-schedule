import { randomUUID } from "node:crypto";
import { Router } from "express";
import type { Response } from "express";
import type { DatabaseSync } from "node:sqlite";
import { publicUser, requireAuthentication, requireRole } from "./auth.ts";
import type { UserRow } from "./auth.ts";
import { hashPassword } from "./passwords.ts";

export class UserWriteError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function bodyWith(body: unknown, fields: string[]): Record<string, unknown> {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== fields.length ||
    fields.some((k) => !(k in body))
  ) {
    throw new UserWriteError(400, "Dados da pessoa inválidos.");
  }

  return body as Record<string, unknown>;
}

function identity(body: Record<string, unknown>) {
  if (
    typeof body.name !== "string" ||
    !body.name.trim() ||
    body.name.trim().length > 100 ||
    /[\u0000-\u001f\u007f]/.test(body.name) ||
    typeof body.email !== "string" ||
    body.email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())
  ) {
    throw new UserWriteError(400, "Informe nome (até 100 caracteres) e e-mail válido.");
  }

  return { name: body.name.trim(), email: body.email.trim().toLowerCase() };
}

function password(value: unknown): string {
  if (typeof value !== "string" || value.length < 6 || Buffer.byteLength(value, "utf8") > 512) {
    throw new UserWriteError(400, "A senha deve ter ao menos 6 caracteres e no máximo 512 bytes.");
  }

  return value;
}

function person(database: DatabaseSync, id: string) {
  const row = database.prepare("SELECT id,name,email,role,active FROM users WHERE id=?").get(id) as
    | UserRow
    | undefined;
  if (!row) {
    throw new UserWriteError(404, "Pessoa não encontrada.");
  }
  if (row.role === "admin") {
    throw new UserWriteError(403, "Este cadastro permite gerenciar somente alunos e professores.");
  }

  return row;
}

function checkAuthor(database: DatabaseSync, response: Response) {
  const auth = response.locals.auth;
  const row = database
    .prepare(
      `SELECT u.id FROM users u JOIN sessions s ON s.user_id=u.id
    WHERE u.id=? AND u.active=1 AND u.role='admin' AND s.token_hash=? AND s.expires_at>?`,
    )
    .get(auth.user.id, auth.tokenHash, Date.now());
  if (!row) {
    throw new UserWriteError(401, "Sessão inválida ou expirada. Entre novamente.");
  }
}

function transaction<T>(database: DatabaseSync, write: () => T): T {
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = write();
    database.exec("COMMIT");

    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    if ((error as { errcode?: number }).errcode === 2067) {
      throw new UserWriteError(409, "Este e-mail já está cadastrado.");
    }
    throw error;
  }
}

export function createUsersRouter(database: DatabaseSync) {
  const router = Router();
  router.use(requireAuthentication(database), requireRole("admin"));
  router.get("/", (_request, response) => {
    const rows = database
      .prepare("SELECT id,name,email,role,active FROM users ORDER BY name COLLATE NOCASE,id")
      .all() as UserRow[];
    response.json({ users: rows.map(publicUser) });
  });
  router.post("/", async (request, response) => {
    const body = bodyWith(request.body, ["name", "email", "role", "password"]);
    const { name, email } = identity(body);
    if (body.role !== "student" && body.role !== "teacher") {
      throw new UserWriteError(400, "Escolha aluno ou professor.");
    }
    const hash = await hashPassword(password(body.password));
    checkAuthor(database, response);
    const user = transaction(database, () => {
      const id = randomUUID();
      database
        .prepare("INSERT INTO users(id,name,email,role,password_hash) VALUES(?,?,?,?,?)")
        .run(id, name, email, body.role as string, hash);

      return person(database, id);
    });
    response.status(201).json({ user: publicUser(user) });
  });
  router.patch("/:id", (request, response) => {
    const body = bodyWith(request.body, ["name", "email"]);
    const { name, email } = identity(body);
    const id = String(request.params.id);
    const user = transaction(database, () => {
      const previous = person(database, id);
      database.prepare("UPDATE users SET name=?,email=? WHERE id=?").run(name, email, id);
      if (previous.email !== email) {
        database.prepare("DELETE FROM sessions WHERE user_id=?").run(id);
      }

      return person(database, id);
    });
    response.json({ user: publicUser(user) });
  });
  router.patch("/:id/active", (request, response) => {
    const body = bodyWith(request.body, ["active"]);
    if (typeof body.active !== "boolean") {
      throw new UserWriteError(400, "Informe se o acesso deve estar ativo.");
    }
    const id = String(request.params.id);
    const user = transaction(database, () => {
      person(database, id);
      database.prepare("UPDATE users SET active=? WHERE id=?").run(body.active ? 1 : 0, id);
      if (!body.active) {
        database.prepare("DELETE FROM sessions WHERE user_id=?").run(id);
      }

      return person(database, id);
    });
    response.json({ user: publicUser(user) });
  });
  router.post("/:id/password", async (request, response) => {
    const body = bodyWith(request.body, ["password"]);
    const id = String(request.params.id);
    person(database, id);
    const hash = await hashPassword(password(body.password));
    checkAuthor(database, response);
    transaction(database, () => {
      person(database, id);
      database.prepare("UPDATE users SET password_hash=? WHERE id=?").run(hash, id);
      database.prepare("DELETE FROM sessions WHERE user_id=?").run(id);
    });
    response.status(204).end();
  });

  return router;
}
