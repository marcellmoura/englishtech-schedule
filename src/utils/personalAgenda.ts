import { Lesson } from "../types/Lesson";

export function personalAgenda(lessons: Lesson[], now = Date.now()) {
  const ordered = [...lessons].sort(
    (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id),
  );
  const nextLesson = ordered.find(
    (lesson) => lesson.status === "scheduled" && Date.parse(lesson.startsAt) > now,
  );

  return {
    nextLesson,
    upcoming: ordered.filter(
      (lesson) => lesson.id !== nextLesson?.id && Date.parse(lesson.startsAt) > now,
    ),
    previous: ordered.filter((lesson) => Date.parse(lesson.startsAt) <= now).reverse(),
  };
}
