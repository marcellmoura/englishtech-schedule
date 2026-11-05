import { useState } from "react";
import { FlatList, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { AdminAgendaFilters } from "../components/AdminAgendaFilters";
import { AppHeader } from "../components/AppHeader";
import { AppButton } from "../components/AppButton";
import { LessonListItem } from "../components/LessonListItem";
import { formatCount } from "../utils/formatCount";
import { SummaryLine } from "../components/SummaryLine";
import { AgendaState } from "../components/AgendaState";
import { useLessons } from "../contexts/LessonsContext";
import { RootStackParamList } from "../types/navigation";
import { filterAdminLessons, initialAdminFilters } from "../utils/adminAgendaFilters";
import {
  getCountedLessonCount,
  getReplacementPendingCount,
  isReplacementPending,
} from "../utils/lessonCalculations";
import { agendaControls, layout, typography } from "../theme/tokens";

type Props = NativeStackScreenProps<RootStackParamList, "AdminAgenda">;

export function AdminAgendaScreen({ navigation, route }: Props) {
  const { lessons, isLoading, errorMessage, reloadLessons, canManageLessons } = useLessons();
  const [filters, setFilters] = useState(initialAdminFilters);
  const visibleLessons = filterAdminLessons(lessons, filters);

  return (
    <SafeAreaView style={layout.screen}>
      <FlatList
        data={visibleLessons}
        keyExtractor={(lesson) => lesson.id}
        contentContainerStyle={layout.content}
        refreshing={isLoading}
        onRefresh={() => void reloadLessons()}
        ListHeaderComponent={
          <View>
            <AppHeader
              onNotifications={() => navigation.navigate("Notifications")}
              title="Agenda"
              subtitle="Administração"
              userName={route.params.userName}
              action={
                <AppButton
                  label="+ Aula"
                  variant="primary"
                  disabled={!canManageLessons}
                  onPress={() => navigation.navigate("CreateLesson")}
                />
              }
            />
            <View style={[agendaControls.row, { marginBottom: 8 }]}>
              <View style={[agendaControls.leading, agendaControls.shortcutGroup]}>
                <AppButton
                  label={`Reposições${!isLoading && !errorMessage ? ` (${getReplacementPendingCount(lessons)})` : ""}`}
                  style={agendaControls.wideShortcut}
                  accessibilityLabel="Abrir todas as reposições pendentes"
                  onPress={() => navigation.navigate("PendingReplacements")}
                />
                <AppButton
                  style={agendaControls.shortcut}
                  label="Pessoas"
                  onPress={() => navigation.navigate("People")}
                />
              </View>
              <AppButton
                style={agendaControls.trailing}
                label="Histórico"
                accessibilityLabel="Histórico de ocorrências"
                onPress={() => navigation.navigate("History", {})}
              />
            </View>
            <AdminAgendaFilters lessons={lessons} filters={filters} onChange={setFilters} />
            <AgendaState />
            {!isLoading && !errorMessage ? (
              <SummaryLine
                title="Nesta seleção"
                label="Resumo da seleção"
                items={[
                  formatCount(visibleLessons.length, "aula", "aulas"),
                  formatCount(
                    getCountedLessonCount(visibleLessons),
                    "contabilizada",
                    "contabilizadas",
                  ),
                  formatCount(
                    getReplacementPendingCount(visibleLessons),
                    "reposição pendente",
                    "reposições pendentes",
                  ),
                ]}
                action={
                  <AppButton
                    label="Resumo mensal"
                    onPress={() => navigation.navigate("MonthlySummary")}
                  />
                }
              />
            ) : null}
            <Text style={layout.section}>Aulas da seleção</Text>
          </View>
        }
        ListEmptyComponent={
          !isLoading && !errorMessage && lessons.length ? (
            <View style={{ gap: 8 }}>
              <Text style={typography.caption}>Nenhuma aula para os filtros selecionados.</Text>
              <AppButton
                label="Ver todas as aulas"
                onPress={() => setFilters({ ...initialAdminFilters(), dateMode: "all" })}
              />
            </View>
          ) : undefined
        }
        renderItem={({ item: lesson }) => (
          <LessonListItem lesson={lesson} lessons={lessons} audience="admin">
            <View style={layout.row}>
              <AppButton
                label="Histórico"
                variant="ghost"
                accessibilityLabel={`Ver histórico de ${lesson.studentName ?? "aluno"}, ${lesson.dateLabel}`}
                onPress={() => navigation.navigate("History", { lessonId: lesson.id })}
              />
              {isReplacementPending(lesson) ? (
                <AppButton
                  label="Agendar reposição"
                  disabled={!canManageLessons}
                  accessibilityLabel={`Agendar reposição de ${lesson.studentName ?? "aluno"}, ${lesson.dateLabel}`}
                  onPress={() =>
                    navigation.navigate("ScheduleReplacement", { lessonId: lesson.id })
                  }
                />
              ) : null}
              {lesson.status === "scheduled" && Date.parse(lesson.startsAt) > Date.now() ? (
                <AppButton
                  label="Cancelar"
                  variant="danger"
                  disabled={!canManageLessons}
                  accessibilityLabel={`Cancelar aula de ${lesson.studentName ?? "aluno"}, ${lesson.dateLabel}, ${lesson.time}`}
                  onPress={() => navigation.navigate("AdminCancelLesson", { lessonId: lesson.id })}
                />
              ) : null}
              {lesson.status === "scheduled" ? (
                <AppButton
                  label="Editar"
                  variant="ghost"
                  disabled={!canManageLessons}
                  onPress={() => navigation.navigate("EditLesson", { lessonId: lesson.id })}
                />
              ) : null}
            </View>
          </LessonListItem>
        )}
        ListFooterComponent={
          <Text style={[typography.caption, { marginTop: 16 }]}>
            Lista e resumo seguem os filtros da agenda. O atalho Reposições reúne as pendências de
            todas as datas.
          </Text>
        }
      />
    </SafeAreaView>
  );
}
