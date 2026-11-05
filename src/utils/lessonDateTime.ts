import { LessonInput } from "../types/Lesson";

export function lessonStartsAt(input: LessonInput) {
  const dateMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(input.date);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(input.time);
  if (!dateMatch || !timeMatch) {
    throw new Error("Informe uma data e um horário válidos.");
  }
  const [, dayText, monthText, yearText] = dateMatch;
  const [, hourText, minuteText] = timeMatch;
  const day = Number(dayText);
  const month = Number(monthText) - 1;
  const year = Number(yearText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const date = new Date(year, month, day, hour, minute);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute ||
    hour > 23 ||
    minute > 59
  ) {
    throw new Error("Informe uma data e um horário válidos.");
  }

  return date.toISOString();
}
