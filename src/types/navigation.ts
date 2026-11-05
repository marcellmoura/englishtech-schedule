import { Lesson } from "./Lesson";

export type RootStackParamList = {
  Login: undefined;
  Notifications: undefined;
  MonthlySummary: undefined;
  AdminCancelLesson: { lessonId: string };
  People: undefined;
  StudentAgenda: { userName: string };
  TeacherAgenda: { userName: string };
  AdminAgenda: { userName: string };
  History: { lessonId?: string };
  CreateLesson: undefined;
  PendingReplacements: undefined;
  ScheduleReplacement: { lessonId: string };
  EditLesson: { lessonId: string };
  LessonDetails: {
    lesson: Lesson;
    userName: string;
  };
};
