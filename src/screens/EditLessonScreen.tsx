import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { View, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "../components/AppHeader";
import { layout, typography } from "../theme/tokens";

import { LessonForm } from "../components/LessonForm";
import { useLessons } from "../contexts/LessonsContext";
import { RootStackParamList } from "../types/navigation";

type Props = NativeStackScreenProps<RootStackParamList, "EditLesson">;

export function EditLessonScreen({ navigation, route }: Props) {
  const { lessons, updateLesson } = useLessons();
  const { lessonId } = route.params;
  const lesson = lessons.find((item) => item.id === lessonId);

  if (!lesson || lesson.status !== "scheduled") {
    return (
      <SafeAreaView style={layout.screen}>
        <View style={layout.content}>
          <AppHeader
            title={lesson ? "Edição indisponível" : "Aula não encontrada"}
            onBack={() => navigation.goBack()}
          />
          <Text style={typography.body}>
            {lesson
              ? "Aulas com ocorrência registrada não podem ser editadas nesta versão."
              : "Volte à agenda e selecione uma aula disponível."}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <LessonForm
      key={lesson.id}
      title="Editar aula"
      description="Altere data e horário. Participantes e duração serão mantidos."
      submitLabel="Salvar alterações"
      studentName={lesson.studentName ?? "Aluno"}
      teacherName={lesson.teacherName}
      initialDate={new Date(lesson.startsAt)}
      onSubmit={(input) => updateLesson(lessonId, input)}
      onBack={() => navigation.goBack()}
    />
  );
}
