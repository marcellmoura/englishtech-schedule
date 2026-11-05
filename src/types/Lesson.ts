export type LessonStatus =
  | "scheduled"
  | "absence-reported"
  | "cancelled-by-teacher"
  | "completed"
  | "student-absent";

export type AbsenceType = "replacement" | "counted";

export type Lesson = {
  id: string;
  dateLabel: string;
  time: string;
  startsAt: string;
  teacherName: string;
  studentId?: string;
  studentName?: string;
  teacherId?: string;
  endsAt?: string;
  title: string;
  status: LessonStatus;
  absenceType?: AbsenceType;
  replacementLessonId?: string;
  replacesLessonId?: string;
};

export type LessonInput = {
  date: string;
  time: string;
};

export type LessonResult = { success: true } | { success: false; message: string };

export type LessonRecord = Omit<Lesson, "dateLabel" | "time"> & {
  studentId: string;
  studentName: string;
  teacherId: string;
  endsAt: string;
};

export type CreateLessonInput = LessonInput & { studentId: string; teacherId: string };

export type LessonOutcome = "completed" | "student-absent";

export type AdminCancellationReason = "student-absence" | "teacher-cancellation";
