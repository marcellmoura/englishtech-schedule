import { useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { AppHeader } from "../components/AppHeader";
import { AppButton } from "../components/AppButton";
import { StatusBadge } from "../components/StatusBadge";
import { LessonReplacementInfo } from "../components/LessonReplacementInfo";
import { useLessons } from "../contexts/LessonsContext";
import { colors } from "../theme/colors";
import { layout, typography } from "../theme/tokens";
import { RootStackParamList } from "../types/navigation";

type Props = NativeStackScreenProps<RootStackParamList, "LessonDetails">;

export function LessonDetailsScreen({ navigation, route }: Props) {
  const { lesson: lessonFromRoute } = route.params;
  const { lessons, reportAbsence, canReportAbsence } = useLessons();

  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  const selectedLesson = lessons.find((item) => item.id === lessonFromRoute.id);
  if (!selectedLesson) {
    return (
      <SafeAreaView style={layout.screen}>
        <View style={layout.content}>
          <AppHeader title="Aula não disponível" onBack={() => navigation.goBack()} />
          <Text style={typography.body}>Volte à agenda e atualize a lista de aulas.</Text>
        </View>
      </SafeAreaView>
    );
  }
  const lesson = selectedLesson;

  async function handleReportAbsence() {
    if (
      pending.current ||
      !canReportAbsence ||
      lesson.status !== "scheduled" ||
      Date.parse(lesson.startsAt) <= Date.now()
    ) {
      return;
    }
    pending.current = true;
    setIsSaving(true);
    setErrorMessage("");
    try {
      const result = await reportAbsence(lesson.id);
      if (mounted.current && !result.success) {
        setErrorMessage(result.message);
      }
    } catch {
      if (mounted.current) {
        setErrorMessage(
          "Não foi possível confirmar a ausência. Atualize a agenda e tente novamente.",
        );
      }
    } finally {
      pending.current = false;
      if (mounted.current) {
        setIsSaving(false);
      }
    }
  }

  function getResultTitle() {
    if (lesson.replacementLessonId) {
      return "Reposição agendada pelo administrativo";
    }
    if (lesson.status === "completed") {
      return "Aula realizada";
    }

    if (lesson.status === "student-absent") {
      return "Aluno ausente — aula contabilizada";
    }

    if (lesson.status === "cancelled-by-teacher") {
      return "Aula cancelada pelo professor";
    }

    if (lesson.absenceType === "replacement") {
      return "Ausência com direito à reposição";
    }

    return "Ausência contabilizada";
  }

  function getResultDescription() {
    if (lesson.replacementLessonId) {
      return "A reposição desta ocorrência já foi agendada pelo administrativo. Consulte a aula vinculada na agenda. O registro original foi preservado.";
    }
    if (lesson.status === "completed") {
      return "O professor registrou que a aula foi realizada. Ela será contabilizada para o aluno e para o professor.";
    }

    if (lesson.status === "student-absent") {
      return "O professor registrou que o aluno não compareceu. A aula será contabilizada para o aluno e para o professor.";
    }

    if (lesson.status === "cancelled-by-teacher") {
      return "Esta aula foi cancelada por motivo do professor. O administrativo deverá entrar em contato para organizar a reposição.";
    }

    if (lesson.absenceType === "replacement") {
      return "A ausência foi informada com pelo menos 24 horas de antecedência. O administrativo deverá entrar em contato para organizar a reposição.";
    }

    return "A ausência foi informada com menos de 24 horas de antecedência. A aula será contabilizada para o aluno e para o professor.";
  }

  const hasOccurrence = lesson.status !== "scheduled";

  return (
    <SafeAreaView style={layout.screen}>
      <ScrollView contentContainerStyle={layout.content}>
        <AppHeader title="Detalhes da aula" onBack={() => navigation.goBack()} />
        <View style={[layout.surface, { gap: 16 }]}>
          <View>
            <Text style={typography.caption}>Data</Text>
            <Text style={typography.name}>{lesson.dateLabel}</Text>
          </View>
          <View>
            <Text style={typography.caption}>Horário</Text>
            <Text style={typography.name}>{lesson.time}</Text>
          </View>
          <View>
            <Text style={typography.caption}>Professor</Text>
            <Text style={typography.name}>{lesson.teacherName}</Text>
          </View>
          <View>
            <Text style={typography.caption}>Tipo de aula</Text>
            <Text style={typography.body}>{lesson.title}</Text>
          </View>
          <StatusBadge lesson={lesson} />
          <LessonReplacementInfo lesson={lesson} lessons={lessons} />
        </View>
        {hasOccurrence ? (
          <View style={{ gap: 8, marginTop: 24 }}>
            <Text style={typography.section}>{getResultTitle()}</Text>
            <Text style={typography.body}>{getResultDescription()}</Text>
          </View>
        ) : Date.parse(lesson.startsAt) <= Date.now() ? (
          <Text style={[typography.caption, { marginTop: 20 }]}>
            Esta aula já começou. O resultado será registrado pelo professor.
          </Text>
        ) : (
          <AppButton
            label={isSaving ? "Registrando…" : "Não poderei comparecer"}
            disabled={!canReportAbsence}
            loading={isSaving}
            onPress={handleReportAbsence}
            style={{ marginTop: 20 }}
          />
        )}
        {errorMessage ? (
          <Text
            accessibilityRole="alert"
            style={[typography.caption, { color: colors.danger, marginTop: 12 }]}
          >
            {errorMessage}
          </Text>
        ) : null}
        <Text style={layout.section}>Regra de reposição</Text>
        <Text style={typography.caption}>
          Ao informar a ausência com pelo menos 24 horas de antecedência, o aluno terá direito à
          reposição. Com menos de 24 horas, a aula será contabilizada.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
