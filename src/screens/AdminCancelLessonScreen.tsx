import { useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { AppHeader } from "../components/AppHeader";
import { AppButton } from "../components/AppButton";
import { ScreenState } from "../components/ScreenState";
import { useAuth } from "../contexts/AuthContext";
import { useLessons } from "../contexts/LessonsContext";
import { AdminCancellationReason } from "../types/Lesson";
import { RootStackParamList } from "../types/navigation";
import { layout, typography } from "../theme/tokens";

type Props = NativeStackScreenProps<RootStackParamList, "AdminCancelLesson">;

export function AdminCancelLessonScreen({ navigation, route }: Props) {
  const { session } = useAuth();
  const token = session?.token;
  const currentToken = useRef(token);
  currentToken.current = token;
  const { lessons, isLoading, errorMessage, reloadLessons, canManageLessons, cancelLessonByAdmin } =
    useLessons();
  const lesson = lessons.find((item) => item.id === route.params.lessonId);
  const [reason, setReason] = useState<AdminCancellationReason | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);
  const available =
    !!lesson && lesson.status === "scheduled" && Date.parse(lesson.startsAt) > Date.now();

  async function confirm() {
    if (pending.current || !reason || !canManageLessons) {
      return;
    }
    if (!lesson || lesson.status !== "scheduled" || Date.parse(lesson.startsAt) <= Date.now()) {
      setError("Selecione uma aula agendada que ainda não começou.");

      return;
    }
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      const result = await cancelLessonByAdmin(lesson.id, reason);
      if (!mounted.current || currentToken.current !== token) {
        return;
      }
      if (result.success) {
        navigation.goBack();
      } else {
        setError(result.message);
      }
    } catch {
      if (mounted.current && currentToken.current === token) {
        setError(
          "Não foi possível confirmar o cancelamento. Atualize a agenda antes de tentar novamente.",
        );
      }
    } finally {
      pending.current = false;
      if (mounted.current && currentToken.current === token) {
        setSaving(false);
      }
    }
  }

  return (
    <SafeAreaView style={layout.screen}>
      <ScrollView contentContainerStyle={[layout.content, { gap: 12 }]}>
        <AppHeader
          title="Cancelar aula"
          subtitle="Registro administrativo"
          disabled={saving}
          onBack={() => navigation.goBack()}
        />
        <ScreenState
          loading={isLoading}
          error={errorMessage}
          onRetry={() => void reloadLessons()}
        />
        {!isLoading && !errorMessage ? (
          lesson ? (
            <>
              <View style={[layout.surface, { gap: 6 }]}>
                <Text style={typography.name}>
                  {lesson.studentName ?? "Aluno"} · {lesson.teacherName}
                </Text>
                <Text style={typography.body}>
                  {lesson.dateLabel} · {lesson.time}
                </Text>
                <Text style={typography.caption}>A aula e seu histórico serão preservados.</Text>
              </View>
              {!available && !saving ? (
                <ScreenState error="Esta aula já começou ou possui ocorrência. Volte à agenda para conferir o estado atual." />
              ) : null}
              <Text style={typography.name}>Qual é o motivo?</Text>
              <AppButton
                label={`${reason === "teacher-cancellation" ? "✓ " : ""}Cancelamento pelo professor`}
                variant={reason === "teacher-cancellation" ? "primary" : "secondary"}
                disabled={saving || !available}
                onPress={() => setReason("teacher-cancellation")}
              />
              <Text style={typography.caption}>
                Gera reposição pendente e não contabiliza esta aula.
              </Text>
              <AppButton
                label={`${reason === "student-absence" ? "✓ " : ""}Ausência informada pelo aluno`}
                variant={reason === "student-absence" ? "primary" : "secondary"}
                disabled={saving || !available}
                onPress={() => setReason("student-absence")}
              />
              <Text style={typography.caption}>
                Com pelo menos 24 horas de antecedência, gera reposição. Com menos de 24 horas, a
                aula é contabilizada. O prazo considera o momento desta confirmação.
              </Text>
              <Text style={typography.caption}>
                Você será registrado como autor. Aluno, professor e demais administradores ativos
                receberão avisos.
              </Text>
              <ScreenState error={error} />
              <AppButton
                label="Confirmar cancelamento"
                variant="danger"
                loading={saving}
                disabled={!available || !reason || !canManageLessons || saving}
                onPress={() => void confirm()}
              />
            </>
          ) : (
            <ScreenState empty="Aula não encontrada nesta agenda. Volte e selecione uma aula disponível." />
          )
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
