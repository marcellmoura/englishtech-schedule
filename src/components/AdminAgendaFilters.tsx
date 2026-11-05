import { useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { Lesson, LessonStatus } from "../types/Lesson";
import {
  AdminAgendaFilters as Filters,
  agendaRangeError,
  initialAdminFilters,
  localDateKey,
  participantOptions,
  statusOptions,
  validAgendaDate,
} from "../utils/adminAgendaFilters";
import { FilterChoices } from "./FilterSelect";
import { AppButton } from "./AppButton";
import { AppSheet } from "./AppSheet";
import { DateSelectionSheet } from "./DateSelectionSheet";
import { ScreenState } from "./ScreenState";
import { colors } from "../theme/colors";
import { agendaControls, layout, typography, radius } from "../theme/tokens";

type Props = { lessons: Lesson[]; filters: Filters; onChange: (filters: Filters) => void };

type Field = "studentId" | "teacherId" | "status";

type DateField = "date" | "fromDate" | "toDate";

const displayDate = (value: string) =>
  value ? value.split("-").reverse().join("/") : "Selecionar";

export function AdminAgendaFilters({ lessons, filters, onChange }: Props) {
  const [panel, setPanel] = useState<"filters" | "date" | null>(null);
  const [draft, setDraft] = useState(filters);
  const [editing, setEditing] = useState<Field | null>(null);
  const [dateField, setDateField] = useState<DateField | null>(null);
  const [error, setError] = useState("");
  const students = participantOptions(lessons, "student");
  const teachers = participantOptions(lessons, "teacher");
  const range = filters.dateMode === "range";
  const activeCount =
    [filters.studentId, filters.teacherId, filters.status].filter(Boolean).length + (range ? 1 : 0);
  const chosenDate =
    filters.dateMode === "today" || filters.dateMode === "all"
      ? new Date()
      : new Date(`${range ? filters.fromDate : filters.date}T12:00:00`);

  function selectMode(mode: "today" | "date" | "all", date = filters.date) {
    onChange({ ...filters, dateMode: mode, date, fromDate: "", toDate: "" });
  }

  function shift(delta: number) {
    const date = new Date(chosenDate);
    date.setDate(date.getDate() + delta);
    selectMode("date", localDateKey(date));
  }

  function openFilters() {
    setDraft({ ...filters });
    setEditing(null);
    setDateField(null);
    setError("");
    setPanel("filters");
  }

  function apply() {
    const message =
      draft.dateMode === "range"
        ? agendaRangeError(draft.fromDate, draft.toDate)
        : draft.dateMode === "date" && !validAgendaDate(draft.date)
          ? "Selecione uma data válida."
          : "";
    if (message) {
      setError(message);

      return;
    }
    onChange({
      ...draft,
      fromDate: draft.dateMode === "range" ? draft.fromDate : "",
      toDate: draft.dateMode === "range" ? draft.toDate : "",
    });
    setPanel(null);
  }

  const fields = [
    { key: "studentId" as const, label: "Aluno", options: students },
    { key: "teacherId" as const, label: "Professor", options: teachers },
    { key: "status" as const, label: "Status", options: statusOptions },
  ];
  const current = fields.find((field) => field.key === editing);
  const rangeLabel = range
    ? `${filters.fromDate.slice(8)}/${filters.fromDate.slice(5, 7)}–${filters.toDate.slice(8)}/${filters.toDate.slice(5, 7)} ▾`
    : "";

  return (
    <View style={{ gap: 8 }}>
      <View style={agendaControls.row}>
        <View style={[agendaControls.leading, styles.dateGroup]}>
          {!range ? (
            <AppButton
              label="‹"
              accessibilityLabel="Dia anterior"
              variant="ghost"
              onPress={() => shift(-1)}
              style={styles.arrow}
            />
          ) : null}
          <AppButton
            label={
              range
                ? rangeLabel
                : filters.dateMode === "all"
                  ? "Todas as datas ▾"
                  : `${chosenDate.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "")} ▾`
            }
            accessibilityLabel={range ? "Alterar período" : "Escolher data"}
            variant="ghost"
            onPress={() => (range ? openFilters() : setPanel("date"))}
            style={styles.dateButton}
          />
          {!range ? (
            <AppButton
              label="›"
              accessibilityLabel="Próximo dia"
              variant="ghost"
              onPress={() => shift(1)}
              style={styles.arrow}
            />
          ) : null}
        </View>
        <AppButton
          style={agendaControls.trailing}
          label={`Filtros${activeCount ? ` (${activeCount})` : ""}`}
          onPress={openFilters}
        />
      </View>
      <View style={[layout.row, { justifyContent: "space-between" }]}>
        <Text style={[typography.caption, { flex: 1 }]}>
          {range
            ? `De ${displayDate(filters.fromDate)} até ${displayDate(filters.toDate)}`
            : filters.dateMode === "all"
              ? "Consulta geral"
              : chosenDate.toLocaleDateString("pt-BR", { weekday: "long", year: "numeric" })}
        </Text>
        <AppButton label="Hoje" variant="ghost" onPress={() => selectMode("today")} />
      </View>
      {activeCount ? (
        <View style={layout.row}>
          {range ? (
            <AppButton
              label="Período ×"
              accessibilityLabel="Remover período e voltar para hoje"
              variant="ghost"
              style={styles.chip}
              onPress={() => selectMode("today")}
            />
          ) : null}
          {fields
            .filter((field) => !!filters[field.key])
            .map((field) => (
              <AppButton
                key={field.key}
                label={`${field.options.find((option) => option.id === filters[field.key])?.label ?? "Seleção indisponível"} ×`}
                accessibilityLabel={`Remover filtro ${field.label}`}
                variant="ghost"
                style={styles.chip}
                onPress={() => onChange({ ...filters, [field.key]: "" })}
              />
            ))}
        </View>
      ) : null}
      <AppSheet
        visible={panel === "filters"}
        title={
          dateField
            ? dateField === "fromDate"
              ? "Data inicial"
              : dateField === "toDate"
                ? "Data final"
                : "Data da aula"
            : current
              ? current.label
              : "Filtrar agenda"
        }
        onClose={() => setPanel(null)}
      >
        {dateField ? (
          <DateSelectionSheet
            embedded
            visible
            value={
              draft[dateField] ? new Date(`${draft[dateField]}T12:00:00`) : new Date(chosenDate)
            }
            onClose={() => setDateField(null)}
            onApply={(date) => {
              setDraft({ ...draft, [dateField]: localDateKey(date) });
              setError("");
              setDateField(null);
            }}
          />
        ) : current ? (
          <>
            <AppButton
              label="‹ Voltar aos filtros"
              variant="ghost"
              onPress={() => setEditing(null)}
            />
            <FilterChoices
              key={current.key}
              label={current.label}
              options={current.options}
              value={draft[current.key]}
              onChange={(id) => {
                setDraft({ ...draft, [current.key]: id as LessonStatus });
                setEditing(null);
              }}
            />
          </>
        ) : (
          <>
            <Text style={typography.name}>Data das aulas</Text>
            <View style={layout.row}>
              {(
                [
                  { mode: "today", label: "Hoje" },
                  { mode: "date", label: "Um dia" },
                  { mode: "range", label: "Período" },
                  { mode: "all", label: "Todas as datas" },
                ] as const
              ).map((item) => (
                <AppButton
                  key={item.mode}
                  label={item.label}
                  variant={draft.dateMode === item.mode ? "primary" : "secondary"}
                  onPress={() => {
                    setDraft({ ...draft, dateMode: item.mode });
                    setError("");
                  }}
                />
              ))}
            </View>
            {draft.dateMode === "range" ? (
              <>
                <Text style={typography.caption}>
                  Inclui os dias inicial e final inteiros, pela data de início da aula no horário
                  local.
                </Text>
                <AppButton
                  label={`De: ${displayDate(draft.fromDate)}`}
                  onPress={() => setDateField("fromDate")}
                />
                <AppButton
                  label={`Até: ${displayDate(draft.toDate)}`}
                  onPress={() => setDateField("toDate")}
                />
              </>
            ) : draft.dateMode === "date" ? (
              <AppButton
                label={`Data: ${displayDate(draft.date)}`}
                onPress={() => setDateField("date")}
              />
            ) : null}
            {fields.map((field) => (
              <View key={field.key} style={{ gap: 4 }}>
                <Text style={typography.caption}>{field.label}</Text>
                <AppButton
                  label={`${field.options.find((option) => option.id === draft[field.key])?.label ?? "Seleção indisponível"} ▾`}
                  onPress={() => setEditing(field.key)}
                />
              </View>
            ))}
            <ScreenState error={error} />
            <View style={layout.row}>
              <AppButton
                label="Limpar"
                onPress={() => {
                  setDraft(initialAdminFilters());
                  setError("");
                }}
                style={{ flex: 1 }}
              />
              <AppButton
                label="Aplicar filtros"
                variant="primary"
                onPress={apply}
                style={{ flex: 1 }}
              />
            </View>
          </>
        )}
      </AppSheet>
      <DateSelectionSheet
        visible={panel === "date"}
        value={chosenDate}
        onClose={() => setPanel(null)}
        onApply={(date) => {
          selectMode("date", localDateKey(date));
          setPanel(null);
        }}
        onAll={() => {
          selectMode("all");
          setPanel(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  dateGroup: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
  },
  dateButton: { flex: 1, paddingHorizontal: 8 },
  arrow: { width: 44, minHeight: 44, paddingHorizontal: 6, flexShrink: 0 },
  chip: { backgroundColor: colors.infoSurface },
});
