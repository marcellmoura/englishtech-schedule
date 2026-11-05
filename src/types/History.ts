export type HistoryEventType =
  | "student-absence"
  | "teacher-cancellation"
  | "lesson-completed"
  | "student-absent"
  | "replacement-scheduled";

export type HistoryEvent = {
  id: string;
  type: HistoryEventType;
  occurredAt: string;
  actorId: string;
  actorName: string;
  lessonId: string;
  startsAt: string;
  studentName: string;
  teacherName: string;
  absenceType?: "replacement" | "counted";
  replacementLessonId?: string;
  replacementStartsAt?: string;
};

export type HistoryPage = { events: HistoryEvent[]; hasMore: boolean; nextOffset: number | null };

export type HistoryFilters = {
  studentId: string;
  teacherId: string;
  type: HistoryEventType | "";
  fromDate: string;
  toDate: string;
};
