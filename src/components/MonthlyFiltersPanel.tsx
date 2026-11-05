import { useState } from "react";
import { Text, View } from "react-native";
import { Lesson } from "../types/Lesson";
import { participantOptions } from "../utils/adminAgendaFilters";
import { MonthlyFilters, validMonthlyPeriod } from "../utils/monthlySummary";
import { AppSheet } from "./AppSheet";
import { AppButton } from "./AppButton";
import { FormField } from "./FormField";
import { FilterChoices } from "./FilterSelect";
import { layout, typography } from "../theme/tokens";

type Props = {
  lessons: Lesson[];
  value: MonthlyFilters;
  administrative: boolean;
  onChange: (value: MonthlyFilters) => void;
};

const months = Array.from({ length: 12 }, (_, i) => ({
  id: String(i + 1),
  label: new Date(2026, i, 1).toLocaleDateString("pt-BR", { month: "long" }),
}));

export function MonthlyFiltersPanel({ lessons, value, administrative, onChange }: Props) {
  const [visible, setVisible] = useState(false);
  const [draft, setDraft] = useState(value);
  const [year, setYear] = useState(String(value.year));
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<"month" | "studentId" | "teacherId" | null>(null);
  const fields = [
    { key: "month" as const, label: "Mês", options: months, selected: String(draft.month) },
    {
      key: "studentId" as const,
      label: "Aluno",
      options: participantOptions(lessons, "student"),
      selected: draft.studentId,
    },
    {
      key: "teacherId" as const,
      label: "Professor",
      options: participantOptions(lessons, "teacher"),
      selected: draft.teacherId,
    },
  ];
  const current = fields.find((field) => field.key === editing);

  function open() {
    setDraft({ ...value });
    setYear(String(value.year));
    setError("");
    setEditing(null);
    setVisible(true);
  }

  function apply() {
    if (!/^\d{4}$/.test(year) || !validMonthlyPeriod(Number(year), draft.month)) {
      setError("Informe um ano entre 1900 e 9999.");

      return;
    }
    onChange({
      ...draft,
      year: Number(year),
      ...(!administrative ? { studentId: "", teacherId: "" } : {}),
    });
    setVisible(false);
  }

  return (
    <>
      <AppButton
        label={administrative ? "Mês, ano e filtros" : "Mês e ano"}
        accessibilityLabel="Selecionar mês, ano e filtros do resumo mensal"
        onPress={open}
      />
      <AppSheet
        visible={visible}
        title={current ? current.label : "Resumo mensal"}
        onClose={() => setVisible(false)}
      >
        {current ? (
          <>
            <AppButton
              label="‹ Voltar ao período"
              variant="ghost"
              onPress={() => setEditing(null)}
            />
            <FilterChoices
              key={current.key}
              label={current.label}
              options={current.options}
              value={current.selected}
              onChange={(id) => {
                setDraft({ ...draft, [current.key]: current.key === "month" ? Number(id) : id });
                setEditing(null);
              }}
            />
          </>
        ) : (
          <>
            <Text style={typography.caption}>
              O período usa a data de início da aula, no horário local, e o resultado atual. Fechar
              descarta as alterações.
            </Text>
            <AppButton
              label={`Mês: ${months[draft.month - 1].label} ▾`}
              onPress={() => setEditing("month")}
            />
            <FormField
              label="Ano"
              value={year}
              onChangeText={(text) => {
                setYear(text);
                setError("");
              }}
              keyboardType="number-pad"
              maxLength={4}
              error={error}
            />
            {administrative
              ? fields
                  .slice(1)
                  .map((field) => (
                    <AppButton
                      key={field.key}
                      label={`${field.label}: ${field.options.find((option) => option.id === field.selected)?.label ?? "Seleção indisponível"} ▾`}
                      onPress={() => setEditing(field.key)}
                    />
                  ))
              : null}
            <View style={layout.row}>
              {administrative ? (
                <AppButton
                  label="Limpar pessoas"
                  onPress={() => setDraft({ ...draft, studentId: "", teacherId: "" })}
                />
              ) : null}
              <AppButton label="Aplicar período" variant="primary" onPress={apply} />
            </View>
          </>
        )}
      </AppSheet>
    </>
  );
}
