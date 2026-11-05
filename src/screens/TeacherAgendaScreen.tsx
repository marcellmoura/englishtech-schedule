import { useEffect, useRef, useState } from "react";
import { Alert, FlatList, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { AppHeader } from "../components/AppHeader";
import { AppButton } from "../components/AppButton";
import { LessonListItem } from "../components/LessonListItem";
import { AgendaLessonTabs } from "../components/AgendaLessonTabs";
import { personalAgenda } from "../utils/personalAgenda";
import { formatCount } from "../utils/formatCount";
import { SummaryLine } from "../components/SummaryLine";
import { AgendaState } from "../components/AgendaState";
import { useLessons } from "../contexts/LessonsContext";
import { Lesson, LessonOutcome } from "../types/Lesson";
import { RootStackParamList } from "../types/navigation";
import { getCountedLessonCount } from "../utils/lessonCalculations";
import { layout, typography } from "../theme/tokens";
import { colors } from "../theme/colors";

type Props = NativeStackScreenProps<RootStackParamList, "TeacherAgenda">;

export function TeacherAgendaScreen({ navigation, route }: Props) {
  const { userName } = route.params;
  const {
    lessons,
    isLoading,
    errorMessage,
    reloadLessons,
    canRegisterResults,
    canCancelLessons,
    cancelLessonByTeacher,
    markLessonCompleted,
    markStudentAbsent,
  } = useLessons();

  const [listView, setListView] = useState<"upcoming" | "previous">("upcoming");
  const { nextLesson: todayLesson, upcoming, previous } = personalAgenda(lessons);
  const visible = listView === "upcoming" ? upcoming : previous;
  const countedLessonCount = getCountedLessonCount(lessons);

  const [savingId, setSavingId] = useState<string | null>(null);
  const [operationError, setOperationError] = useState("");
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  function handleCancelLesson(lesson: Lesson) {
    if (pending.current || !canCancelLessons) {
      return;
    }
    pending.current = true;
    Alert.alert(
      "Cancelar aula?",
      `${lesson.studentName ?? "Aluno"} — ${lesson.dateLabel}, ${lesson.time}. A aula ficará como reposição pendente para o administrativo organizar.`,
      [
        {
          text: "Voltar",
          style: "cancel",
          onPress: () => {
            pending.current = false;
          },
        },
        {
          text: "Cancelar aula",
          style: "destructive",
          onPress: () => {
            void submitCancellation(lesson.id);
          },
        },
      ],
      { cancelable: false },
    );
  }

  async function submitCancellation(lessonId: string) {
    if (!mounted.current) {
      pending.current = false;

      return;
    }
    setSavingId(lessonId);
    setOperationError("");
    try {
      const result = await cancelLessonByTeacher(lessonId);
      if (mounted.current && !result.success) {
        setOperationError(result.message);
      }
    } finally {
      pending.current = false;
      if (mounted.current) {
        setSavingId(null);
      }
    }
  }

  function renderCancelButton(lesson: Lesson, highlighted = false) {
    if (lesson.status !== "scheduled" || Date.parse(lesson.startsAt) <= Date.now()) {
      return null;
    }
    const disabled = !canCancelLessons || savingId !== null;

    return (
      <AppButton
        label={savingId === lesson.id ? "Cancelando…" : "Cancelar aula"}
        variant={highlighted ? "onPrimary" : "danger"}
        accessibilityLabel={`Cancelar aula de ${lesson.studentName ?? "aluno"}, ${lesson.dateLabel}, ${lesson.time}`}
        disabled={disabled}
        loading={savingId === lesson.id}
        onPress={() => handleCancelLesson(lesson)}
      />
    );
  }

  function handleRegisterResult(lesson: Lesson, status: LessonOutcome) {
    if (pending.current || !canRegisterResults) {
      return;
    }
    pending.current = true;
    Alert.alert(
      status === "completed" ? "Confirmar aula realizada?" : "Registrar aluno ausente?",
      `${lesson.studentName ?? "Aluno"} — ${lesson.dateLabel}, ${lesson.time}. A aula será contabilizada no resumo do aluno e do professor.`,
      [
        {
          text: "Voltar",
          style: "cancel",
          onPress: () => {
            pending.current = false;
          },
        },
        {
          text: "Confirmar",
          onPress: () => {
            void submitResult(lesson.id, status);
          },
        },
      ],
      { cancelable: false },
    );
  }

  async function submitResult(lessonId: string, status: LessonOutcome) {
    if (!mounted.current) {
      pending.current = false;

      return;
    }
    setSavingId(lessonId);
    setOperationError("");
    try {
      const result = await (status === "completed"
        ? markLessonCompleted(lessonId)
        : markStudentAbsent(lessonId));
      if (mounted.current && !result.success) {
        setOperationError(result.message);
      }
    } finally {
      pending.current = false;
      if (mounted.current) {
        setSavingId(null);
      }
    }
  }

  function renderResultButtons(lesson: Lesson) {
    if (lesson.status !== "scheduled" || !lesson.endsAt || Date.parse(lesson.endsAt) > Date.now()) {
      return null;
    }
    const disabled = !canRegisterResults || savingId !== null;

    return (
      <View style={{ gap: 8 }}>
        {(["completed", "student-absent"] as const).map((status) => (
          <AppButton
            key={status}
            label={
              savingId === lesson.id
                ? "Salvando…"
                : status === "completed"
                  ? "Aula realizada"
                  : "Aluno ausente"
            }
            variant={status === "completed" ? "secondary" : "ghost"}
            disabled={disabled}
            loading={savingId === lesson.id}
            accessibilityLabel={`${status === "completed" ? "Aula realizada" : "Aluno ausente"}, ${lesson.studentName ?? "aluno"}, ${lesson.dateLabel}, ${lesson.time}`}
            onPress={() => handleRegisterResult(lesson, status)}
          />
        ))}
      </View>
    );
  }

  return (
    <SafeAreaView style={layout.screen}>
      <FlatList
        data={isLoading || errorMessage ? [] : visible}
        keyExtractor={(lesson) => lesson.id}
        contentContainerStyle={layout.content}
        refreshing={isLoading}
        onRefresh={() => void reloadLessons()}
        ListHeaderComponent={
          <View>
            <AppHeader
              onNotifications={() => navigation.navigate("Notifications")}
              title="Minha agenda"
              subtitle="Professor"
              userName={userName}
            />
            <AgendaState />
            {!isLoading && !errorMessage ? (
              <SummaryLine
                title="Total geral"
                label="Resumo de todas as aulas"
                items={[
                  formatCount(countedLessonCount, "aula contabilizada", "aulas contabilizadas"),
                ]}
                action={
                  <AppButton
                    label="Resumo mensal"
                    onPress={() => navigation.navigate("MonthlySummary")}
                  />
                }
              />
            ) : null}
            {operationError ? (
              <Text
                accessibilityRole="alert"
                style={[typography.caption, { color: colors.danger }]}
              >
                {operationError}
              </Text>
            ) : null}
            <Text style={layout.section}>Próxima aula</Text>
            {todayLesson ? (
              <LessonListItem lesson={todayLesson} lessons={lessons} audience="teacher" highlighted>
                {renderCancelButton(todayLesson, true)}
              </LessonListItem>
            ) : !isLoading && !errorMessage ? (
              <Text style={typography.caption}>Nenhuma próxima aula agendada.</Text>
            ) : null}
            <Text style={layout.section}>Suas aulas</Text>
            <AgendaLessonTabs value={listView} onChange={setListView} />
            <Text style={typography.caption}>
              {listView === "upcoming"
                ? "Demais aulas futuras, em ordem de horário."
                : "Aulas que já começaram, das mais recentes para as mais antigas."}
            </Text>
          </View>
        }
        ListEmptyComponent={
          !isLoading && !errorMessage ? (
            <Text style={[typography.caption, { marginTop: 12 }]}>
              {listView === "upcoming" ? "Nenhuma outra aula futura." : "Nenhuma aula anterior."}
            </Text>
          ) : undefined
        }
        renderItem={({ item: lesson }) => (
          <LessonListItem lesson={lesson} lessons={lessons} audience="teacher">
            {renderCancelButton(lesson)}
            {renderResultButtons(lesson)}
          </LessonListItem>
        )}
        ListFooterComponent={
          <Text style={[typography.caption, { marginTop: 16 }]}>
            Após o término de cada aula agendada, registre o resultado no cartão correspondente. O
            total inclui aulas realizadas, aluno ausente e ausência informada com menos de 24 horas.
          </Text>
        }
      />
    </SafeAreaView>
  );
}
