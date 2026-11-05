import { useEffect, useState } from "react";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "../components/AppHeader";
import { ScreenState } from "../components/ScreenState";
import { layout } from "../theme/tokens";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import axios from "axios";
import { LessonForm } from "../components/LessonForm";
import { UserSelect } from "../components/UserSelect";
import { useAuth } from "../contexts/AuthContext";
import { useLessons } from "../contexts/LessonsContext";
import { getUsers } from "../services/userService";
import { getApiErrorMessage } from "../services/api";
import { AuthUser } from "../types/Auth";
import { RootStackParamList } from "../types/navigation";

type Props = NativeStackScreenProps<RootStackParamList, "CreateLesson">;

function getSuggestedDate() {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  date.setHours(18, 0, 0, 0);

  return date;
}

export function CreateLessonScreen({ navigation }: Props) {
  const { session } = useAuth();
  const { createLesson } = useLessons();
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [studentId, setStudentId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const token = session?.token;
  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError("");
    if (!token) {
      setIsLoading(false);

      return;
    }
    getUsers(token, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) {
          return;
        }
        const active = result.filter((user) => user.active);
        setUsers(active);
        setStudentId(active.find((user) => user.role === "student")?.id ?? "");
        setTeacherId(active.find((user) => user.role === "teacher")?.id ?? "");
      })
      .catch((failure) => {
        if (!controller.signal.aborted && !axios.isCancel(failure)) {
          setError(getApiErrorMessage(failure, "agenda"));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [token, attempt]);

  if (isLoading || error || !studentId || !teacherId) {
    return (
      <SafeAreaView style={layout.screen}>
        <View style={layout.content}>
          <AppHeader title="Cadastrar aula" onBack={() => navigation.goBack()} />
          <ScreenState
            loading={isLoading}
            error={error}
            empty={
              !studentId || !teacherId
                ? "Cadastre um aluno e um professor ativos antes de criar aulas."
                : undefined
            }
            onRetry={() => setAttempt((value) => value + 1)}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <LessonForm
      title="Cadastrar aula"
      description="Selecione os participantes, a data e o horário. Duração: uma hora."
      submitLabel="Cadastrar aula"
      studentName={users.find((user) => user.id === studentId)?.name ?? "Aluno"}
      teacherName={users.find((user) => user.id === teacherId)?.name ?? "Professor"}
      participants={
        <>
          <UserSelect
            label="Aluno"
            users={users.filter((user) => user.role === "student")}
            selectedId={studentId}
            onChange={setStudentId}
          />
          <UserSelect
            label="Professor"
            users={users.filter((user) => user.role === "teacher")}
            selectedId={teacherId}
            onChange={setTeacherId}
          />
        </>
      }
      initialDate={getSuggestedDate()}
      onSubmit={(input) => createLesson({ ...input, studentId, teacherId })}
      onBack={() => navigation.goBack()}
    />
  );
}
