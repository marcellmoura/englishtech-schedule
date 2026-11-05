import { useState } from "react";
import { FlatList, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { AppButton } from "../components/AppButton";
import { AppHeader } from "../components/AppHeader";
import { AgendaState } from "../components/AgendaState";
import { LessonListItem } from "../components/LessonListItem";
import { AgendaLessonTabs } from "../components/AgendaLessonTabs";
import { personalAgenda } from "../utils/personalAgenda";
import { formatCount } from "../utils/formatCount";
import { SummaryLine } from "../components/SummaryLine";
import { useLessons } from "../contexts/LessonsContext";
import { RootStackParamList } from "../types/navigation";
import { getCountedLessonCount } from "../utils/lessonCalculations";
import { layout, typography } from "../theme/tokens";

type Props = NativeStackScreenProps<RootStackParamList, "StudentAgenda">;

export function StudentAgendaScreen({ navigation, route }: Props) {
  const { lessons, isLoading, errorMessage, reloadLessons } = useLessons();
  const [listView, setListView] = useState<"upcoming" | "previous">("upcoming");
  const { nextLesson, upcoming, previous } = personalAgenda(lessons);
  const visible = listView === "upcoming" ? upcoming : previous;

  function openLesson(lessonId: string) {
    const lesson = lessons.find((item) => item.id === lessonId);
    if (lesson) {
      navigation.navigate("LessonDetails", { lesson, userName: route.params.userName });
    }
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
              userName={route.params.userName}
              subtitle="Aluno"
            />
            <AgendaState />
            {!isLoading && !errorMessage ? (
              <SummaryLine
                title="Total geral"
                label="Resumo de todas as aulas"
                items={[
                  formatCount(
                    getCountedLessonCount(lessons),
                    "aula contabilizada",
                    "aulas contabilizadas",
                  ),
                  `${lessons.length} no total`,
                ]}
                action={
                  <AppButton
                    label="Resumo mensal"
                    onPress={() => navigation.navigate("MonthlySummary")}
                  />
                }
              />
            ) : null}
            <Text style={layout.section}>Próxima aula</Text>
            {nextLesson ? (
              <LessonListItem
                lesson={nextLesson}
                lessons={lessons}
                audience="student"
                highlighted
                onPress={() => openLesson(nextLesson.id)}
              />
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
        renderItem={({ item }) => (
          <LessonListItem
            lesson={item}
            lessons={lessons}
            audience="student"
            onPress={() => openLesson(item.id)}
          />
        )}
      />
    </SafeAreaView>
  );
}
