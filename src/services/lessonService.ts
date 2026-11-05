import axios from "axios";
import { lessonStartsAt } from "../utils/lessonDateTime";
import { api } from "./api";
import {
  AdminCancellationReason,
  CreateLessonInput,
  Lesson,
  LessonInput,
  LessonOutcome,
  LessonRecord,
} from "../types/Lesson";

function isLessonRecord(value: unknown): value is LessonRecord {
  if (!value || typeof value !== "object") {
    return false;
  }
  const item = value as Record<string, unknown>;
  const requiredStringFields = [
    "id",
    "studentId",
    "studentName",
    "teacherId",
    "teacherName",
    "title",
    "startsAt",
    "endsAt",
  ];
  const hasRequiredFields = requiredStringFields.every(
    (key) => typeof item[key] === "string" && (item[key] as string).length > 0,
  );
  if (!hasRequiredFields) {
    return false;
  }
  const startsAt = Date.parse(item.startsAt as string);
  const endsAt = Date.parse(item.endsAt as string);
  const hasValidPeriod = Number.isFinite(startsAt) && Number.isFinite(endsAt) && endsAt > startsAt;
  if (!hasValidPeriod) {
    return false;
  }

  const hasValidStatus = [
    "scheduled",
    "absence-reported",
    "cancelled-by-teacher",
    "completed",
    "student-absent",
  ].includes(String(item.status));
  if (!hasValidStatus) {
    return false;
  }

  for (const key of ["replacementLessonId", "replacesLessonId"]) {
    if (
      item[key] !== undefined &&
      (typeof item[key] !== "string" || !item[key] || item[key] === item.id)
    ) {
      return false;
    }
  }

  return item.status === "absence-reported"
    ? item.absenceType === "replacement" || item.absenceType === "counted"
    : item.absenceType === undefined;
}

export function formatLesson(record: LessonRecord): Lesson {
  const startsAt = new Date(record.startsAt);
  const endsAt = new Date(record.endsAt);
  const dateLabel = startsAt.toLocaleDateString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const timeOptions = { hour: "2-digit", minute: "2-digit", hour12: false } as const;

  return {
    ...record,
    dateLabel,
    time: `${startsAt.toLocaleTimeString("pt-BR", timeOptions)} às ${endsAt.toLocaleTimeString("pt-BR", timeOptions)}`,
  };
}

export async function getLessons(token: string, signal?: AbortSignal): Promise<Lesson[]> {
  const response = await api.get<unknown>("/lessons", {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  const data = response.data;
  if (
    !data ||
    typeof data !== "object" ||
    !("lessons" in data) ||
    !Array.isArray(data.lessons) ||
    !data.lessons.every(isLessonRecord)
  ) {
    throw new Error("A API retornou uma agenda inválida. Tente atualizar novamente.");
  }

  return data.lessons.map(formatLesson);
}

function readSavedLesson(data: unknown): Lesson {
  if (!data || typeof data !== "object" || !("lesson" in data) || !isLessonRecord(data.lesson)) {
    throw new Error(
      "Não foi possível confirmar a aula salva. Atualize a agenda antes de tentar novamente.",
    );
  }

  return formatLesson(data.lesson);
}

export async function createLesson(token: string, input: CreateLessonInput) {
  const response = await api.post<unknown>(
    "/lessons",
    {
      studentId: input.studentId,
      teacherId: input.teacherId,
      startsAt: lessonStartsAt(input),
    },
    { headers: { Authorization: `Bearer ${token}` } },
  );

  return readSavedLesson(response.data);
}

export async function updateLesson(token: string, id: string, input: LessonInput) {
  const response = await api.put<unknown>(
    `/lessons/${encodeURIComponent(id)}`,
    {
      startsAt: lessonStartsAt(input),
    },
    { headers: { Authorization: `Bearer ${token}` } },
  );

  return readSavedLesson(response.data);
}

export function getLessonWriteErrorMessage(error: unknown) {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 401) {
      return "Sua sessão expirou. Entre novamente.";
    }
    const data: unknown = error.response?.data;
    if (
      [400, 403, 404, 409].includes(error.response?.status ?? 0) &&
      data &&
      typeof data === "object" &&
      "message" in data &&
      typeof data.message === "string"
    ) {
      return data.message;
    }
    if (!error.response) {
      return "Não foi possível confirmar o salvamento. Atualize a agenda antes de tentar novamente.";
    }

    return "Não foi possível salvar a aula. Tente novamente.";
  }

  return error instanceof Error ? error.message : "Não foi possível salvar a aula.";
}

export async function reportAbsence(token: string, id: string): Promise<Lesson> {
  const response = await api.post<unknown>(
    `/lessons/${encodeURIComponent(id)}/absence`,
    {},
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );

  return readSavedLesson(response.data);
}

export async function cancelLessonByTeacher(token: string, id: string): Promise<Lesson> {
  const response = await api.post<unknown>(
    `/lessons/${encodeURIComponent(id)}/cancel`,
    {},
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );

  return readSavedLesson(response.data);
}

export async function registerLessonResult(
  token: string,
  id: string,
  status: LessonOutcome,
): Promise<Lesson> {
  const response = await api.post<unknown>(
    `/lessons/${encodeURIComponent(id)}/result`,
    { status },
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );

  return readSavedLesson(response.data);
}

export async function scheduleReplacement(
  token: string,
  originalId: string,
  input: LessonInput,
): Promise<Lesson[]> {
  const response = await api.post<unknown>(
    `/lessons/${encodeURIComponent(originalId)}/replacement`,
    {
      startsAt: lessonStartsAt(input),
    },
    { headers: { Authorization: `Bearer ${token}` } },
  );
  const data = response.data;
  const lesson = readSavedLesson(data);
  if (
    !data ||
    typeof data !== "object" ||
    !("originalLesson" in data) ||
    !isLessonRecord(data.originalLesson) ||
    data.originalLesson.id !== originalId ||
    data.originalLesson.replacementLessonId !== lesson.id ||
    lesson.replacesLessonId !== originalId
  ) {
    throw new Error(
      "Não foi possível confirmar a reposição. Atualize a agenda antes de tentar novamente.",
    );
  }

  return [formatLesson(data.originalLesson), lesson];
}

export async function cancelLessonByAdmin(
  token: string,
  id: string,
  reason: AdminCancellationReason,
): Promise<Lesson> {
  const response = await api.post<unknown>(
    `/lessons/${encodeURIComponent(id)}/admin-cancel`,
    { reason },
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );

  return readSavedLesson(response.data);
}
