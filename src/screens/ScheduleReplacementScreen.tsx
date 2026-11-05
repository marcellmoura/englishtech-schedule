import { useRef } from "react";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "../components/AppHeader";
import { layout, typography } from "../theme/tokens";
import { LessonForm } from "../components/LessonForm";
import { useLessons } from "../contexts/LessonsContext";
import { RootStackParamList } from "../types/navigation";
import { isReplacementPending } from "../utils/lessonCalculations";

type Props = NativeStackScreenProps<RootStackParamList, "ScheduleReplacement">;

export function ScheduleReplacementScreen({ navigation, route }: Props) {
  const { lessons, scheduleReplacement } = useLessons();
  const submitting = useRef(false);
  const lesson = lessons.find((item) => item.id === route.params.lessonId);
  if (!lesson || (!isReplacementPending(lesson) && !submitting.current)) {
    return (
      <SafeAreaView style={layout.screen}>
        <View style={layout.content}>
          <AppHeader title="Reposição indisponível" onBack={() => navigation.goBack()} />
          <Text style={typography.body}>Volte e atualize a agenda para conferir a pendência.</Text>
        </View>
      </SafeAreaView>
    );
  }
  const date = new Date();
  date.setDate(date.getDate() + 7);
  date.setHours(18, 0, 0, 0);

  return (
    <LessonForm
      title="Agendar reposição"
      description={`Aula original: ${lesson.dateLabel}, ${lesson.time}. Informe o novo horário acordado com os envolvidos. Aluno, professor e duração serão mantidos.`}
      submitLabel="Agendar reposição"
      studentName={lesson.studentName ?? "Aluno"}
      teacherName={lesson.teacherName}
      initialDate={date}
      onSubmit={async (input) => {
        submitting.current = true;
        const result = await scheduleReplacement(lesson.id, input);
        if (!result.success) {
          submitting.current = false;
        }

        return result;
      }}
      onBack={() => navigation.goBack()}
    />
  );
}
