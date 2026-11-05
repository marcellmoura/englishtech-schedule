import { Lesson } from "../types/Lesson";
import { isReplacementPending } from "./lessonCalculations";

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();

export function pendingReplacements(lessons: Lesson[], search = "") {
  const query = normalize(search);

  return lessons
    .filter(
      (lesson) =>
        isReplacementPending(lesson) &&
        (!query || normalize(`${lesson.studentName ?? ""} ${lesson.teacherName}`).includes(query)),
    )
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id));
}
