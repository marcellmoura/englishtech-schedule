import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import type { RequestHandler } from "express";
import type { DatabaseSync } from "node:sqlite";

import { dummyPasswordHash, verifyPassword } from "./passwords.ts";

export type UserRole = "student" | "teacher" | "admin";

export type UserRow = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: number;
};

export type PublicUser = Omit<UserRow, "active"> & { active: boolean };

type AuthSession = { tokenHash: string; user: PublicUser };

const sessionDuration = 8 * 60 * 60 * 1000;

export function publicUser(user: UserRow): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active === 1,
  };
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function requireAuthentication(database: DatabaseSync): RequestHandler {
  return (request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(request.get("authorization") ?? "");
    if (!match) {
      response.status(401).json({ message: "Autenticação necessária." });

      return;
    }

    const hash = tokenHash(match[1]);
    const session = database
      .prepare(
        `
      SELECT u.id, u.name, u.email, u.role, u.active, s.expires_at
      FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?
    `,
      )
      .get(hash) as (UserRow & { expires_at: number }) | undefined;

    if (!session || session.expires_at <= Date.now() || session.active !== 1) {
      database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hash);
      response.status(401).json({ message: "Sessão inválida ou expirada. Entre novamente." });

      return;
    }

    response.locals.auth = { tokenHash: hash, user: publicUser(session) } satisfies AuthSession;
    next();
  };
}

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (_request, response, next) => {
    const auth = response.locals.auth as AuthSession | undefined;
    if (!auth) {
      response.status(401).json({ message: "Autenticação necessária." });

      return;
    }
    if (!roles.includes(auth.user.role)) {
      response.status(403).json({ message: "Você não tem permissão para esta ação." });

      return;
    }
    next();
  };
}

function loginLimiter(): RequestHandler {
  const attempts = new Map<string, { count: number; resetsAt: number }>();
  const windowDuration = 10 * 60 * 1000;

  return (request, response, next) => {
    const now = Date.now();
    for (const [ip, item] of attempts) {
      if (item.resetsAt <= now) {
        attempts.delete(ip);
      }
    }
    const ip = request.ip ?? "unknown";
    const item = attempts.get(ip) ?? { count: 0, resetsAt: now + windowDuration };
    if (item.count >= 10 || (!attempts.has(ip) && attempts.size >= 1000)) {
      response.setHeader(
        "Retry-After",
        String(Math.max(1, Math.ceil((item.resetsAt - now) / 1000))),
      );
      response
        .status(429)
        .json({ message: "Muitas tentativas. Aguarde antes de tentar novamente." });

      return;
    }
    item.count += 1;
    attempts.set(ip, item);
    response.once("finish", () => {
      if (response.statusCode === 200 && attempts.get(ip) === item) {
        item.count = Math.max(0, item.count - 1);
        if (item.count === 0) {
          attempts.delete(ip);
        }
      }
    });
    next();
  };
}

export function createAuthRouter(database: DatabaseSync) {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });

  router.post("/login", loginLimiter(), async (request, response) => {
    const body: unknown = request.body;
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      !("email" in body) ||
      typeof body.email !== "string" ||
      !("password" in body) ||
      typeof body.password !== "string" ||
      body.email.trim().length === 0 ||
      body.email.length > 254 ||
      body.password.length === 0 ||
      Buffer.byteLength(body.password, "utf8") > 512
    ) {
      response.status(400).json({ message: "Informe e-mail e senha válidos." });

      return;
    }

    const email = body.email.trim().toLowerCase();
    const user = database
      .prepare(
        `
      SELECT id, name, email, role, active, password_hash FROM users WHERE email = ?
    `,
      )
      .get(email) as (UserRow & { password_hash: string }) | undefined;
    const passwordMatches = await verifyPassword(
      body.password,
      user?.password_hash ?? dummyPasswordHash,
    );
    if (!user || !passwordMatches || user.active !== 1) {
      response.status(401).json({ message: "E-mail ou senha inválidos." });

      return;
    }

    const current = database
      .prepare(
        `
      SELECT id, name, email, role, active, password_hash FROM users WHERE id = ?
    `,
      )
      .get(user.id) as (UserRow & { password_hash: string }) | undefined;
    if (
      !current ||
      current.active !== 1 ||
      current.email !== email ||
      current.password_hash !== user.password_hash
    ) {
      response.status(401).json({ message: "E-mail ou senha inválidos." });

      return;
    }

    const token = randomBytes(32).toString("base64url");
    const now = Date.now();
    const expiresAt = now + sessionDuration;
    database.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
    database
      .prepare(
        `
      INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)
    `,
      )
      .run(tokenHash(token), current.id, now, expiresAt);
    response.json({
      token,
      expiresAt: new Date(expiresAt).toISOString(),
      user: publicUser(current),
    });
  });

  router.get("/me", requireAuthentication(database), (_request, response) => {
    response.json({ user: (response.locals.auth as AuthSession).user });
  });

  router.post("/logout", requireAuthentication(database), (_request, response) => {
    database
      .prepare("DELETE FROM sessions WHERE token_hash = ?")
      .run((response.locals.auth as AuthSession).tokenHash);
    response.status(204).end();
  });

  return router;
}
