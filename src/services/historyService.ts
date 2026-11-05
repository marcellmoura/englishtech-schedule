import { api } from "./api";
import { HistoryEvent, HistoryPage, HistoryFilters } from "../types/History";

function isHistoryEvent(value: unknown): value is HistoryEvent {
  if (!value || typeof value !== "object") {
    return false;
  }
  const item = value as Record<string, unknown>;
  if (
    !["id", "actorId", "actorName", "lessonId", "studentName", "teacherName"].every(
      (key) => typeof item[key] === "string" && !!item[key],
    )
  ) {
    return false;
  }
  if (
    !["occurredAt", "startsAt"].every(
      (key) => typeof item[key] === "string" && Number.isFinite(Date.parse(item[key] as string)),
    )
  ) {
    return false;
  }
  if (
    ![
      "student-absence",
      "teacher-cancellation",
      "lesson-completed",
      "student-absent",
      "replacement-scheduled",
    ].includes(String(item.type))
  ) {
    return false;
  }
  if (
    item.type === "student-absence"
      ? !["replacement", "counted"].includes(String(item.absenceType))
      : item.absenceType !== undefined
  ) {
    return false;
  }
  if (item.type === "replacement-scheduled") {
    return (
      typeof item.replacementLessonId === "string" &&
      !!item.replacementLessonId &&
      typeof item.replacementStartsAt === "string" &&
      Number.isFinite(Date.parse(item.replacementStartsAt))
    );
  }

  return item.replacementLessonId === undefined && item.replacementStartsAt === undefined;
}

export async function getHistory(
  token: string,
  lessonId?: string,
  offset = 0,
  signal?: AbortSignal,
  filters?: HistoryFilters,
): Promise<HistoryPage> {
  const response = await api.get<unknown>("/history", {
    params: { ...(lessonId ? { lessonId } : {}), offset, ...historyFilterParams(filters) },
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  const data = response.data;
  if (
    !data ||
    typeof data !== "object" ||
    !("events" in data) ||
    !Array.isArray(data.events) ||
    !data.events.every(isHistoryEvent) ||
    !("hasMore" in data) ||
    typeof data.hasMore !== "boolean" ||
    !("nextOffset" in data) ||
    (data.hasMore
      ? data.nextOffset !== offset + 50 || data.events.length !== 50
      : data.nextOffset !== null)
  ) {
    throw new Error("A API retornou um histórico inválido. Tente atualizar novamente.");
  }

  return data as HistoryPage;
}

export function historyEventTitle(event: HistoryEvent) {
  switch (event.type) {
    case "student-absence":
      return event.absenceType === "replacement"
        ? "Ausência com direito à reposição"
        : "Ausência contabilizada";
    case "teacher-cancellation":
      return "Cancelamento pelo professor";
    case "lesson-completed":
      return "Aula realizada";
    case "student-absent":
      return "Aluno ausente — aula contabilizada";
    case "replacement-scheduled":
      return "Reposição agendada";
  }
}

export function historyFilterParams(filters?: HistoryFilters) {
  if (!filters) {
    return {};
  }
  const date = (key: string, nextDay = false) => {
    const value = new Date(`${key}T00:00:00`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(key) ||
      !Number.isFinite(value.getTime()) ||
      `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}` !==
        key
    ) {
      throw new Error("Data do período inválida.");
    }
    if (nextDay) {
      value.setDate(value.getDate() + 1);
    }

    return value.toISOString();
  };
  if (filters.fromDate && filters.toDate && filters.fromDate > filters.toDate) {
    throw new Error("A data inicial deve ser anterior ou igual à final.");
  }

  return {
    ...(filters.studentId ? { studentId: filters.studentId } : {}),
    ...(filters.teacherId ? { teacherId: filters.teacherId } : {}),
    ...(filters.type ? { type: filters.type } : {}),
    ...(filters.fromDate ? { from: date(filters.fromDate) } : {}),
    ...(filters.toDate ? { until: date(filters.toDate, true) } : {}),
  };
}
