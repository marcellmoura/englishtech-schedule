import { Lesson } from "../types/Lesson";

export function lessonStatusText(lesson: Lesson) {
  if (lesson.status === "completed") {
    return "Aula realizada";
  }
  if (lesson.status === "student-absent") {
    return "Aluno ausente — aula contabilizada";
  }
  if (lesson.status === "cancelled-by-teacher") {
    return lesson.replacementLessonId
      ? "Cancelada pelo professor — reposição agendada"
      : "Cancelada pelo professor — reposição pendente";
  }
  if (lesson.status === "absence-reported") {
    return lesson.absenceType === "replacement"
      ? lesson.replacementLessonId
        ? "Ausência informada — reposição agendada"
        : "Ausência informada — reposição pendente"
      : "Ausência informada — aula contabilizada";
  }

  return "Agendada";
}
