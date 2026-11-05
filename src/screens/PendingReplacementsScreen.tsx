import { useState } from "react";
import { FlatList, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { AppHeader } from "../components/AppHeader";
import { AppButton } from "../components/AppButton";
import { FormField } from "../components/FormField";
import { LessonListItem } from "../components/LessonListItem";
import { ScreenState } from "../components/ScreenState";
import { formatCount } from "../utils/formatCount";
import { SummaryLine } from "../components/SummaryLine";
import { useLessons } from "../contexts/LessonsContext";
import { RootStackParamList } from "../types/navigation";
import { pendingReplacements } from "../utils/pendingReplacements";
import { layout, typography } from "../theme/tokens";

type Props = NativeStackScreenProps<RootStackParamList, "PendingReplacements">;

export function PendingReplacementsScreen({ navigation }: Props) {
  const { lessons, isLoading, errorMessage, reloadLessons, canManageLessons } = useLessons();
  const [search, setSearch] = useState("");
  const pending = pendingReplacements(lessons);
  const visible = pendingReplacements(pending, search);

  return (
    <SafeAreaView style={layout.screen}>
      <FlatList
        data={errorMessage ? [] : visible}
        keyExtractor={(lesson) => lesson.id}
        contentContainerStyle={layout.content}
        refreshing={isLoading}
        onRefresh={() => void reloadLessons()}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <AppHeader
              title="Reposições"
              subtitle="Pendentes de agendamento"
              onBack={() => navigation.goBack()}
            />
            <Text style={typography.caption}>
              Todas as datas · aulas mais antigas primeiro. O agendamento mantém o vínculo com a
              aula original.
            </Text>
            <FormField
              label="Buscar aluno ou professor"
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
              placeholder="Digite um nome"
            />
            {search ? (
              <AppButton label="Limpar busca" variant="ghost" onPress={() => setSearch("")} />
            ) : null}
            <ScreenState
              loading={isLoading}
              error={errorMessage}
              onRetry={() => void reloadLessons()}
            />
            {!isLoading && !errorMessage ? (
              <SummaryLine
                label="Resumo das reposições pendentes"
                items={[
                  formatCount(pending.length, "pendente", "pendentes"),
                  formatCount(visible.length, "exibida", "exibidas"),
                ]}
              />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          !isLoading && !errorMessage ? (
            <ScreenState
              empty={
                pending.length
                  ? "Nenhuma pendência para esta busca."
                  : "Nenhuma reposição pendente de agendamento."
              }
            />
          ) : undefined
        }
        renderItem={({ item: lesson }) => (
          <LessonListItem lesson={lesson} lessons={lessons} audience="admin">
            <View style={{ gap: 8 }}>
              <AppButton
                label="Agendar reposição"
                variant="primary"
                disabled={!canManageLessons}
                accessibilityLabel={`Agendar reposição de ${lesson.studentName ?? "aluno"}, ${lesson.dateLabel}`}
                onPress={() => navigation.navigate("ScheduleReplacement", { lessonId: lesson.id })}
              />
              <AppButton
                label="Ver histórico"
                variant="ghost"
                accessibilityLabel={`Ver histórico de ${lesson.studentName ?? "aluno"}, ${lesson.dateLabel}`}
                onPress={() => navigation.navigate("History", { lessonId: lesson.id })}
              />
            </View>
          </LessonListItem>
        )}
        ListFooterComponent={
          <Text style={[typography.caption, { marginTop: 16 }]}>
            Agendar uma reposição retira a ocorrência desta fila. A contabilização da nova aula
            segue o resultado registrado, sem contar novamente a original.
          </Text>
        }
      />
    </SafeAreaView>
  );
}
