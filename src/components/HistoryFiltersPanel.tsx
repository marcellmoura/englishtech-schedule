import { useState } from "react";
import { Text, View } from "react-native";
import { Lesson } from "../types/Lesson";
import { HistoryFilters, HistoryEventType } from "../types/History";
import { participantOptions, localDateKey } from "../utils/adminAgendaFilters";
import { AppButton } from "./AppButton";
import { AppSheet } from "./AppSheet";
import { FilterChoices } from "./FilterSelect";
import { DateSelectionSheet } from "./DateSelectionSheet";
import { layout, typography } from "../theme/tokens";
import { colors } from "../theme/colors";

export const emptyHistoryFilters: HistoryFilters = {
  studentId: "",
  teacherId: "",
  type: "",
  fromDate: "",
  toDate: "",
};

const types = [
  { id: "", label: "Todos os tipos" },
  { id: "student-absence", label: "Ausência informada" },
  { id: "teacher-cancellation", label: "Cancelamento do professor" },
  { id: "lesson-completed", label: "Aula realizada" },
  { id: "student-absent", label: "Aluno ausente" },
  { id: "replacement-scheduled", label: "Reposição agendada" },
];

export function HistoryFiltersPanel({
  lessons,
  filters,
  onChange,
}: {
  lessons: Lesson[];
  filters: HistoryFilters;
  onChange: (value: HistoryFilters) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  const [editing, setEditing] = useState<string | null>(null);
  const [dateField, setDateField] = useState<"fromDate" | "toDate" | null>(null);
  const [error, setError] = useState("");
  const fields = [
    { key: "studentId" as const, label: "Aluno", options: participantOptions(lessons, "student") },
    {
      key: "teacherId" as const,
      label: "Professor",
      options: participantOptions(lessons, "teacher"),
    },
    { key: "type" as const, label: "Ocorrência", options: types },
  ];
  const current = fields.find((f) => f.key === editing);
  const count = Object.values(filters).filter(Boolean).length;
  const display = (date: string) => (date ? date.split("-").reverse().join("/") : "Sem limite");

  return (
    <View style={{ gap: 8, marginVertical: 12 }}>
      <AppButton
        label={`Filtros${count ? ` (${count})` : ""}`}
        onPress={() => {
          setDraft({ ...filters });
          setEditing(null);
          setDateField(null);
          setError("");
          setOpen(true);
        }}
      />
      {count ? (
        <>
          <Text style={typography.caption}>
            Registro: {display(filters.fromDate)} até {display(filters.toDate)}
            {fields
              .map((f) =>
                filters[f.key]
                  ? ` · ${f.options.find((o) => o.id === filters[f.key])?.label ?? "Participante"}`
                  : "",
              )
              .join("")}
          </Text>
          <AppButton
            label="Limpar filtros"
            variant="ghost"
            onPress={() => onChange({ ...emptyHistoryFilters })}
          />
        </>
      ) : null}
      <AppSheet
        visible={open}
        title={dateField ? "Escolher data" : (current?.label ?? "Filtrar histórico")}
        onClose={() => {
          setDateField(null);
          setOpen(false);
        }}
      >
        {dateField ? (
          <DateSelectionSheet
            embedded
            visible={!!dateField}
            value={
              dateField && draft[dateField] ? new Date(`${draft[dateField]}T12:00:00`) : new Date()
            }
            onClose={() => setDateField(null)}
            onApply={(date) => {
              if (dateField) {
                setDraft({ ...draft, [dateField]: localDateKey(date) });
              }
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
              onChange={(value) => {
                setDraft({ ...draft, [current.key]: value as HistoryEventType });
                setEditing(null);
              }}
            />
          </>
        ) : (
          <>
            <Text style={typography.caption}>
              Período da data do registro, incluindo os dias inicial e final. A data da aula é outra
              informação.
            </Text>
            {(["fromDate", "toDate"] as const).map((field) => (
              <AppButton
                key={field}
                label={`${field === "fromDate" ? "De" : "Até"}: ${display(draft[field])}`}
                onPress={() => setDateField(field)}
              />
            ))}
            <AppButton
              label="Remover período"
              variant="ghost"
              onPress={() => setDraft({ ...draft, fromDate: "", toDate: "" })}
            />
            {fields.map((f) => (
              <View key={f.key} style={{ gap: 4 }}>
                <Text style={typography.caption}>{f.label}</Text>
                <AppButton
                  label={`${f.options.find((o) => o.id === draft[f.key])?.label ?? "Seleção indisponível"} ▾`}
                  onPress={() => setEditing(f.key)}
                />
              </View>
            ))}
            {error ? (
              <Text
                accessibilityRole="alert"
                style={[typography.caption, { color: colors.danger }]}
              >
                {error}
              </Text>
            ) : null}
            <View style={layout.row}>
              <AppButton
                label="Limpar"
                onPress={() => {
                  setDraft({ ...emptyHistoryFilters });
                  setError("");
                }}
              />
              <AppButton
                label="Aplicar filtros"
                variant="primary"
                onPress={() => {
                  if (draft.fromDate && draft.toDate && draft.fromDate > draft.toDate) {
                    setError("A data inicial deve ser anterior ou igual à final.");

                    return;
                  }
                  onChange({ ...draft });
                  setOpen(false);
                }}
              />
            </View>
          </>
        )}
      </AppSheet>
    </View>
  );
}
