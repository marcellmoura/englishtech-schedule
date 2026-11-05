import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import axios from "axios";
import { useAuth } from "./AuthContext";
import {
  getLessons,
  cancelLessonByAdmin as cancelRemoteAdminLesson,
  scheduleReplacement as scheduleRemoteReplacement,
  registerLessonResult as registerRemoteResult,
  cancelLessonByTeacher as cancelRemoteLesson,
  reportAbsence as reportRemoteAbsence,
  createLesson as createRemoteLesson,
  updateLesson as updateRemoteLesson,
  getLessonWriteErrorMessage,
} from "../services/lessonService";
import { getApiErrorMessage } from "../services/api";
import {
  AdminCancellationReason,
  CreateLessonInput,
  Lesson,
  LessonInput,
  LessonOutcome,
  LessonResult,
} from "../types/Lesson";

type LessonsContextData = {
  lessons: Lesson[];
  isLoading: boolean;
  errorMessage: string;
  reloadLessons: () => Promise<void>;
  canRegisterResults: boolean;
  canReportAbsence: boolean;
  canCancelLessons: boolean;
  canManageLessons: boolean;
  reportAbsence: (lessonId: string) => Promise<LessonResult>;
  cancelLessonByAdmin: (lessonId: string, reason: AdminCancellationReason) => Promise<LessonResult>;
  cancelLessonByTeacher: (lessonId: string) => Promise<LessonResult>;
  markLessonCompleted: (lessonId: string) => Promise<LessonResult>;
  markStudentAbsent: (lessonId: string) => Promise<LessonResult>;
  createLesson: (input: CreateLessonInput) => Promise<LessonResult>;
  scheduleReplacement: (lessonId: string, input: LessonInput) => Promise<LessonResult>;
  updateLesson: (lessonId: string, input: LessonInput) => Promise<LessonResult>;
};

const LessonsContext = createContext<LessonsContextData | undefined>(undefined);

export function LessonsProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const token = session?.token ?? null;
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [ownerToken, setOwnerToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const requestId = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const ownerRef = useRef<string | null>(null);
  const currentToken = useRef(token);
  currentToken.current = token;

  const reloadLessons = useCallback(async () => {
    const currentRequest = ++requestId.current;
    controller.current?.abort();
    if (!token) {
      setLessons([]);
      setOwnerToken(null);
      ownerRef.current = null;
      setIsLoading(false);
      setErrorMessage("");

      return;
    }
    const abort = new AbortController();
    controller.current = abort;
    if (ownerRef.current !== token) {
      setLessons([]);
    }
    ownerRef.current = token;
    setOwnerToken(token);
    setErrorMessage("");
    setIsLoading(true);
    try {
      const result = await getLessons(token, abort.signal);
      if (currentRequest === requestId.current) {
        setLessons(result);
      }
    } catch (error) {
      if (currentRequest === requestId.current && !axios.isCancel(error)) {
        setLessons([]);
        setErrorMessage(getApiErrorMessage(error, "agenda"));
      }
    } finally {
      if (currentRequest === requestId.current) {
        setIsLoading(false);
      }
    }
  }, [token]);

  useEffect(() => {
    void reloadLessons();

    return () => {
      requestId.current += 1;
      controller.current?.abort();
    };
  }, [reloadLessons]);

  const ownsData = !!token && ownerToken === token;

  function reportAbsence(lessonId: string): Promise<LessonResult> {
    if (!token || session?.user.role !== "student" || !ownsData || isLoading || errorMessage) {
      return Promise.resolve({
        success: false,
        message: "Atualize sua agenda antes de informar a ausência.",
      });
    }
    const lesson = lessons.find((item) => item.id === lessonId);
    if (!lesson || lesson.studentId !== session.user.id) {
      return Promise.resolve({ success: false, message: "Aula não encontrada nesta agenda." });
    }

    return saveLesson(() => reportRemoteAbsence(token, lessonId), "student");
  }

  function cancelLessonByTeacher(lessonId: string): Promise<LessonResult> {
    if (!token || session?.user.role !== "teacher" || !ownsData || isLoading || errorMessage) {
      return Promise.resolve({
        success: false,
        message: "Atualize sua agenda antes de cancelar a aula.",
      });
    }
    const lesson = lessons.find((item) => item.id === lessonId);
    if (!lesson || lesson.teacherId !== session.user.id) {
      return Promise.resolve({ success: false, message: "Aula não encontrada nesta agenda." });
    }

    return saveLesson(() => cancelRemoteLesson(token, lessonId), "teacher");
  }

  function registerResult(lessonId: string, status: LessonOutcome): Promise<LessonResult> {
    if (!token || session?.user.role !== "teacher" || !ownsData || isLoading || errorMessage) {
      return Promise.resolve({
        success: false,
        message: "Atualize sua agenda antes de registrar o resultado.",
      });
    }
    const lesson = lessons.find((item) => item.id === lessonId);
    if (!lesson || lesson.teacherId !== session.user.id) {
      return Promise.resolve({ success: false, message: "Aula não encontrada nesta agenda." });
    }

    return saveLesson(() => registerRemoteResult(token, lessonId, status), "teacher");
  }

  function markLessonCompleted(lessonId: string) {
    return registerResult(lessonId, "completed");
  }

  function cancelLessonByAdmin(
    lessonId: string,
    reason: AdminCancellationReason,
  ): Promise<LessonResult> {
    if (!token || session?.user.role !== "admin" || !ownsData || isLoading || errorMessage) {
      return Promise.resolve({
        success: false,
        message: "Atualize sua agenda antes de registrar o cancelamento.",
      });
    }
    const lesson = lessons.find((item) => item.id === lessonId);
    if (!lesson || lesson.status !== "scheduled" || Date.parse(lesson.startsAt) <= Date.now()) {
      return Promise.resolve({
        success: false,
        message: "Selecione uma aula agendada que ainda não começou.",
      });
    }

    return saveLesson(() => cancelRemoteAdminLesson(token, lessonId, reason));
  }

  function markStudentAbsent(lessonId: string) {
    return registerResult(lessonId, "student-absent");
  }

  function saveLesson(
    request: () => Promise<Lesson>,
    role: "admin" | "student" | "teacher" = "admin",
  ) {
    return saveLessons(async () => [await request()], role);
  }

  async function saveLessons(
    request: () => Promise<Lesson[]>,
    role: "admin" | "student" | "teacher" = "admin",
  ): Promise<LessonResult> {
    if (!token || session?.user.role !== role) {
      return { success: false, message: "Seu perfil não pode realizar esta operação." };
    }
    requestId.current += 1;
    controller.current?.abort();
    setIsLoading(false);
    try {
      const saved = await request();
      if (currentToken.current !== token) {
        return { success: false, message: "A sessão mudou. Entre novamente." };
      }
      requestId.current += 1;
      controller.current?.abort();
      setIsLoading(false);
      ownerRef.current = token;
      setOwnerToken(token);
      setErrorMessage("");
      setLessons((current) =>
        [
          ...current.filter((lesson) => !saved.some((item) => item.id === lesson.id)),
          ...saved,
        ].sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()),
      );

      return { success: true };
    } catch (error) {
      return { success: false, message: getLessonWriteErrorMessage(error) };
    }
  }

  function scheduleReplacement(lessonId: string, input: LessonInput) {
    return saveLessons(() => scheduleRemoteReplacement(token!, lessonId, input));
  }

  function createLesson(input: CreateLessonInput) {
    return saveLesson(() => createRemoteLesson(token!, input));
  }

  function updateLesson(lessonId: string, input: LessonInput) {
    return saveLesson(() => updateRemoteLesson(token!, lessonId, input));
  }

  return (
    <LessonsContext.Provider
      value={{
        lessons: ownsData ? lessons : [],
        isLoading: !!token && (!ownsData || isLoading),
        errorMessage: ownsData ? errorMessage : "",
        reloadLessons,
        canRegisterResults:
          session?.user.role === "teacher" && ownsData && !isLoading && !errorMessage,
        canCancelLessons:
          session?.user.role === "teacher" && ownsData && !isLoading && !errorMessage,
        canReportAbsence:
          session?.user.role === "student" && ownsData && !isLoading && !errorMessage,
        canManageLessons: session?.user.role === "admin" && ownsData && !isLoading && !errorMessage,
        reportAbsence,
        cancelLessonByTeacher,
        cancelLessonByAdmin,
        markLessonCompleted,
        markStudentAbsent,
        createLesson,
        updateLesson,
        scheduleReplacement,
      }}
    >
      {children}
    </LessonsContext.Provider>
  );
}

export function useLessons() {
  const context = useContext(LessonsContext);

  if (!context) {
    throw new Error("useLessons deve ser usado dentro de LessonsProvider.");
  }

  return context;
}
