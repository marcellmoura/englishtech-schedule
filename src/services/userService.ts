import axios from "axios";
import { AuthUser } from "../types/Auth";
import { api, getApiErrorMessage } from "./api";

export type PersonInput = {
  name: string;
  email: string;
  role: "student" | "teacher";
  password: string;
};

function isUser(item: unknown): item is AuthUser {
  if (!item || typeof item !== "object") {
    return false;
  }

  const user = item as Record<string, unknown>;
  const hasRequiredFields = ["id", "name", "email"].every(
    (key) => typeof user[key] === "string" && Boolean(user[key]),
  );
  if (!hasRequiredFields) {
    return false;
  }

  const hasValidRole = ["student", "teacher", "admin"].includes(String(user.role));
  if (!hasValidRole) {
    return false;
  }

  const hasValidStatus = typeof user.active === "boolean";

  return hasValidStatus;
}

export async function getUsers(token: string, signal?: AbortSignal): Promise<AuthUser[]> {
  const { data } = await api.get<unknown>("/users", {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  if (
    !data ||
    typeof data !== "object" ||
    !("users" in data) ||
    !Array.isArray(data.users) ||
    !data.users.every(isUser)
  ) {
    throw new Error("Não foi possível carregar as pessoas. Tente novamente.");
  }

  return data.users;
}

async function writeUser(
  token: string,
  method: "post" | "patch",
  path: string,
  body: unknown,
): Promise<AuthUser> {
  const { data } = await api.request({
    url: path,
    method,
    data: body,
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!isUser(data?.user)) {
    throw new Error(
      "Não foi possível confirmar os dados. Atualize a lista antes de tentar novamente.",
    );
  }

  return data.user;
}

export const createPerson = (token: string, input: PersonInput) =>
  writeUser(token, "post", "/users", input);

export const updatePerson = (
  token: string,
  id: string,
  input: Pick<PersonInput, "name" | "email">,
) => writeUser(token, "patch", `/users/${encodeURIComponent(id)}`, input);

export const setPersonActive = (token: string, id: string, active: boolean) =>
  writeUser(token, "patch", `/users/${encodeURIComponent(id)}/active`, { active });

export async function resetPersonPassword(token: string, id: string, password: string) {
  const response = await api.post(
    `/users/${encodeURIComponent(id)}/password`,
    { password },
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (response.status !== 204) {
    throw new Error("Não foi possível confirmar a redefinição da senha.");
  }
}

export function getPeopleError(error: unknown) {
  if (
    axios.isAxiosError(error) &&
    [400, 403, 404, 409].includes(error.response?.status ?? 0) &&
    typeof error.response?.data?.message === "string"
  ) {
    return error.response.data.message as string;
  }

  return getApiErrorMessage(error, "agenda");
}
