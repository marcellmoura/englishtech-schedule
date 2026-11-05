import { Lesson } from "../types/Lesson";
import { isLessonCounted, isReplacementPending } from "./lessonCalculations";

export type MonthlyFilters = { year: number; month: number; studentId: string; teacherId: string };

export const initialMonthlyFilters = (now = new Date()): MonthlyFilters => ({
  year: now.getFullYear(),
  month: now.getMonth() + 1,
  studentId: "",
  teacherId: "",
});

export function validMonthlyPeriod(year: number, month: number) {
  return (
    Number.isInteger(year) &&
    year >= 1900 &&
    year <= 9999 &&
    Number.isInteger(month) &&
    month >= 1 &&
    month <= 12
  );
}

export function monthlyPeriodLabel(filters: Pick<MonthlyFilters, "year" | "month">) {
  return new Date(filters.year, filters.month - 1, 1).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
}

export function shiftMonthlyPeriod(filters: MonthlyFilters, delta: -1 | 1): MonthlyFilters {
  const date = new Date(filters.year, filters.month - 1 + delta, 1);

  return validMonthlyPeriod(date.getFullYear(), date.getMonth() + 1)
    ? { ...filters, year: date.getFullYear(), month: date.getMonth() + 1 }
    : filters;
}

export function monthlySummary(lessons: Lesson[], filters: MonthlyFilters) {
  if (!validMonthlyPeriod(filters.year, filters.month)) {
    throw new Error("Informe mês e ano válidos.");
  }
  const selected = lessons
    .filter((lesson) => {
      const start = new Date(lesson.startsAt);

      return (
        start.getFullYear() === filters.year &&
        start.getMonth() + 1 === filters.month &&
        (!filters.studentId || lesson.studentId === filters.studentId) &&
        (!filters.teacherId || lesson.teacherId === filters.teacherId)
      );
    })
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id));

  return {
    lessons: selected,
    counted: selected.filter(isLessonCounted).length,
    completed: selected.filter((l) => l.status === "completed").length,
    studentAbsent: selected.filter((l) => l.status === "student-absent").length,
    lateAbsence: selected.filter(
      (l) => l.status === "absence-reported" && l.absenceType === "counted",
    ).length,
    scheduled: selected.filter((l) => l.status === "scheduled").length,
    eligibleAbsence: selected.filter(
      (l) => l.status === "absence-reported" && l.absenceType === "replacement",
    ).length,
    teacherCancelled: selected.filter((l) => l.status === "cancelled-by-teacher").length,
    pendingReplacements: selected.filter(isReplacementPending).length,
  };
}
