import { Lesson, LessonStatus } from "../types/Lesson";

export type AdminAgendaFilters = {
  dateMode: "today" | "date" | "all" | "range";
  fromDate: string;
  toDate: string;
  date: string;
  studentId: string;
  teacherId: string;
  status: LessonStatus | "";
};

export type FilterOption = { id: string; label: string };

export const statusOptions: FilterOption[] = [
  { id: "", label: "Todos os status" },
  { id: "scheduled", label: "Agendada" },
  { id: "absence-reported", label: "Ausência informada" },
  { id: "cancelled-by-teacher", label: "Cancelada pelo professor" },
  { id: "completed", label: "Aula realizada" },
  { id: "student-absent", label: "Aluno ausente" },
];

export function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function initialAdminFilters(now = new Date()): AdminAgendaFilters {
  return {
    fromDate: "",
    toDate: "",
    dateMode: "today",
    date: localDateKey(now),
    studentId: "",
    teacherId: "",
    status: "",
  };
}

export function validAgendaDate(value: string) {
  const date = new Date(`${value}T12:00:00`);

  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(date.getTime()) &&
    localDateKey(date) === value
  );
}

export function agendaRangeError(fromDate?: string, toDate?: string) {
  if (!fromDate || !toDate) {
    return "Selecione as datas inicial e final do período.";
  }
  if (!validAgendaDate(fromDate) || !validAgendaDate(toDate)) {
    return "Selecione datas válidas para o período.";
  }
  if (fromDate > toDate) {
    return "A data inicial deve ser anterior ou igual à final.";
  }

  return "";
}

export function filterAdminLessons(
  lessons: Lesson[],
  filters: AdminAgendaFilters,
  now = new Date(),
) {
  const date = filters.dateMode === "today" ? localDateKey(now) : filters.date;
  if (filters.dateMode === "range" && agendaRangeError(filters.fromDate, filters.toDate)) {
    return [];
  }

  return lessons
    .filter((lesson) => {
      const key = localDateKey(new Date(lesson.startsAt));
      const matchesDate =
        filters.dateMode === "all" ||
        (filters.dateMode === "range"
          ? key >= filters.fromDate && key <= filters.toDate
          : key === date);

      return (
        matchesDate &&
        (!filters.studentId || lesson.studentId === filters.studentId) &&
        (!filters.teacherId || lesson.teacherId === filters.teacherId) &&
        (!filters.status || lesson.status === filters.status)
      );
    })
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id));
}

export function participantOptions(lessons: Lesson[], role: "student" | "teacher"): FilterOption[] {
  const people = new Map<string, string>();
  for (const lesson of lessons) {
    const id = role === "student" ? lesson.studentId : lesson.teacherId;
    const name = role === "student" ? lesson.studentName : lesson.teacherName;
    if (id) {
      people.set(id, name ?? (role === "student" ? "Aluno" : "Professor"));
    }
  }

  return [
    { id: "", label: role === "student" ? "Todos os alunos" : "Todos os professores" },
    ...[...people]
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR")),
  ];
}
