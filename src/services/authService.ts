import { AuthSession } from "../types/Auth";
import { api } from "./api";

function isAuthSession(value: unknown): value is AuthSession {
  if (!value || typeof value !== "object" || !("user" in value)) {
    return false;
  }

  if (!("token" in value) || typeof value.token !== "string") {
    return false;
  }

  const hasValidToken = /^[A-Za-z0-9_-]{43}$/.test(value.token);
  if (!hasValidToken) {
    return false;
  }

  if (!("expiresAt" in value) || typeof value.expiresAt !== "string") {
    return false;
  }

  const expiresAt = Date.parse(value.expiresAt);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    return false;
  }

  const user = value.user;
  if (!user || typeof user !== "object") {
    return false;
  }

  const hasRequiredFields =
    "id" in user &&
    typeof user.id === "string" &&
    user.id.length > 0 &&
    "name" in user &&
    typeof user.name === "string" &&
    user.name.length > 0 &&
    "email" in user &&
    typeof user.email === "string";
  if (!hasRequiredFields) {
    return false;
  }

  const hasValidRole =
    "role" in user && ["student", "teacher", "admin"].includes(String(user.role));
  if (!hasValidRole) {
    return false;
  }

  return "active" in user && user.active === true;
}

export async function login(email: string, password: string): Promise<AuthSession> {
  const response = await api.post<unknown>("/auth/login", {
    email: email.trim().toLowerCase(),
    password,
  });
  if (!isAuthSession(response.data)) {
    throw new Error("A API retornou uma sessão inválida. Verifique o endereço configurado.");
  }

  return response.data;
}

export async function logout(token: string) {
  await api.post("/auth/logout", undefined, {
    headers: { Authorization: `Bearer ${token}` },
  });
}
