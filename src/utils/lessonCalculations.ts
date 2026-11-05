import { Lesson } from "../types/Lesson";

export function isLessonCounted(lesson: Lesson) {
  return (
    lesson.status === "completed" ||
    lesson.status === "student-absent" ||
    (lesson.status === "absence-reported" && lesson.absenceType === "counted")
  );
}

export function getCountedLessonCount(lessons: Lesson[]) {
  return lessons.filter(isLessonCounted).length;
}

export function isReplacementPending(lesson: Lesson) {
  return (
    !lesson.replacementLessonId &&
    (lesson.status === "cancelled-by-teacher" ||
      (lesson.status === "absence-reported" && lesson.absenceType === "replacement"))
  );
}

export function getReplacementPendingCount(lessons: Lesson[]) {
  return lessons.filter(isReplacementPending).length;
}

export function getProgressPercentage(countedLessons: number, totalLessons: number) {
  if (totalLessons === 0) {
    return 0;
  }

  return Math.round((countedLessons / totalLessons) * 100);
}
