import { useState } from "react";
import { FlatList, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAuth } from "../contexts/AuthContext";
import { useLessons } from "../contexts/LessonsContext";
import { AppHeader } from "../components/AppHeader";
import { AppButton } from "../components/AppButton";
import { MonthlyFiltersPanel } from "../components/MonthlyFiltersPanel";
import { LessonListItem } from "../components/LessonListItem";
import { ScreenState } from "../components/ScreenState";
import { SummaryLine } from "../components/SummaryLine";
import {
  initialMonthlyFilters,
  monthlyPeriodLabel,
  monthlySummary,
  shiftMonthlyPeriod,
} from "../utils/monthlySummary";
import { participantOptions } from "../utils/adminAgendaFilters";
import { formatCount } from "../utils/formatCount";
import { RootStackParamList } from "../types/navigation";
import { layout, typography } from "../theme/tokens";
import { colors } from "../theme/colors";

type Props = NativeStackScreenProps<RootStackParamList, "MonthlySummary">;

export function MonthlySummaryScreen({ navigation }: Props) {
  const { session } = useAuth();
  const role = session?.user.role ?? "student";
  const { lessons, isLoading, errorMessage, reloadLessons } = useLessons();
  const [filters, setFilters] = useState(initialMonthlyFilters);
  const [showExplanation, setShowExplanation] = useState(false);
  const authorized =
    role === "admin"
      ? lessons
      : lessons.filter((l) =>
          role === "student" ? l.studentId === session?.user.id : l.teacherId === session?.user.id,
        );
  const effective = role === "admin" ? filters : { ...filters, studentId: "", teacherId: "" };
  const summary = monthlySummary(authorized, effective);
  const ready = !isLoading && !errorMessage;
  const groups = [
    {
      title: "",
      rows: [
        ["Realizadas", summary.completed],
        ["Aluno ausente", summary.studentAbsent],
        ["Aviso com menos de 24h", summary.lateAbsence],
      ],
    },
    {
      title: "Outras situações",
      rows: [
        ["Agendadas", summary.scheduled],
        ["Ausências com direito à reposição", summary.eligibleAbsence],
        ["Canceladas pelo professor", summary.teacherCancelled],
      ],
    },
  ] as const;
  const selection = [
    filters.studentId
      ? (participantOptions(authorized, "student").find((p) => p.id === filters.studentId)?.label ??
        "Aluno selecionado")
      : "Todos os alunos",
    filters.teacherId
      ? (participantOptions(authorized, "teacher").find((p) => p.id === filters.teacherId)?.label ??
        "Professor selecionado")
      : "Todos os professores",
  ];

  return (
    <SafeAreaView style={layout.screen}>
      <FlatList
        data={ready ? summary.lessons : []}
        keyExtractor={(lesson) => lesson.id}
        contentContainerStyle={layout.content}
        refreshing={isLoading}
        onRefresh={() => void reloadLessons()}
        ListHeaderComponent={
          <View style={{ gap: 8 }}>
            <AppHeader
              title="Resumo mensal"
              subtitle={role === "admin" ? "Administração" : "Minhas aulas"}
              onBack={() => navigation.goBack()}
            />
            <View style={[layout.row, { justifyContent: "space-between" }]}>
              <AppButton
                label="‹"
                accessibilityLabel="Mês anterior"
                disabled={filters.year === 1900 && filters.month === 1}
                onPress={() => setFilters(shiftMonthlyPeriod(filters, -1))}
                style={{ minWidth: 44 }}
              />
              <Text style={[typography.name, { flex: 1, textAlign: "center" }]}>
                {monthlyPeriodLabel(filters)}
              </Text>
              <AppButton
                label="›"
                accessibilityLabel="Próximo mês"
                disabled={filters.year === 9999 && filters.month === 12}
                onPress={() => setFilters(shiftMonthlyPeriod(filters, 1))}
                style={{ minWidth: 44 }}
              />
            </View>
            <MonthlyFiltersPanel
              lessons={authorized}
              value={filters}
              administrative={role === "admin"}
              onChange={setFilters}
            />
            {role === "admin" ? (
              <Text style={typography.caption}>{selection.join(" · ")}</Text>
            ) : null}
            <ScreenState
              loading={isLoading}
              error={errorMessage}
              onRetry={() => void reloadLessons()}
            />
            {ready ? (
              <>
                <SummaryLine
                  label="Totais do mês selecionado"
                  items={[
                    formatCount(summary.lessons.length, "aula no período", "aulas no período"),
                  ]}
                />
                <View style={[layout.surface, { gap: 12 }]}>
                  <View
                    style={[layout.row, { justifyContent: "space-between", flexWrap: "nowrap" }]}
                  >
                    <Text style={[typography.name, { flex: 1 }]}>Contabilizadas neste mês</Text>
                    <Text
                      style={[typography.title, { color: colors.primary }]}
                      accessibilityLabel={formatCount(
                        summary.counted,
                        "aula contabilizada neste mês",
                        "aulas contabilizadas neste mês",
                      )}
                    >
                      {summary.counted}
                    </Text>
                  </View>
                  {groups.map((group) => (
                    <View key={group.title || "counted"} style={{ gap: 8 }}>
                      {group.title ? (
                        <Text
                          style={[
                            typography.name,
                            { paddingTop: 12, borderTopWidth: 1, borderColor: colors.border },
                          ]}
                        >
                          {group.title}
                        </Text>
                      ) : null}
                      {group.rows.map(([label, count]) => (
                        <View
                          key={label}
                          style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}
                        >
                          <Text style={[typography.body, { flex: 1 }]}>{label}</Text>
                          <Text style={[typography.name, { minWidth: 28, textAlign: "right" }]}>
                            {count}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
                <Text style={typography.caption}>
                  {formatCount(
                    summary.pendingReplacements,
                    "reposição pendente",
                    "reposições pendentes",
                  )}{" "}
                  nestas aulas.
                </Text>
                <AppButton
                  label={showExplanation ? "Ocultar explicação" : "Como funciona a contagem"}
                  variant="ghost"
                  accessibilityState={{ expanded: showExplanation }}
                  style={{ alignSelf: "flex-start" }}
                  onPress={() => setShowExplanation((value) => !value)}
                />
                {showExplanation ? (
                  <View style={{ gap: 8 }}>
                    <Text style={typography.caption}>
                      O mês considera o início da aula no horário local. Os números refletem os
                      resultados registrados até agora.
                    </Text>
                    <Text style={typography.caption}>
                      Somam ao total: aulas realizadas, aluno ausente e ausência informada com menos
                      de 24 horas. As outras situações ficam fora do total.
                    </Text>
                    <Text style={typography.caption}>
                      A reposição conta pelo próprio resultado e mês, sem somar novamente a aula de
                      origem. As pendências indicadas pertencem às aulas deste período.
                    </Text>
                  </View>
                ) : null}
                <Text style={[typography.section, { marginTop: 8 }]}>Aulas do período</Text>
              </>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          ready ? (
            <ScreenState empty="Nenhuma aula para o mês e os filtros selecionados." />
          ) : undefined
        }
        renderItem={({ item }) => (
          <LessonListItem lesson={item} lessons={authorized} audience={role} />
        )}
      />
    </SafeAreaView>
  );
}
