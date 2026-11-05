import { useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { AppSheet } from "./AppSheet";
import { AppButton } from "./AppButton";
import { localDateKey } from "../utils/adminAgendaFilters";
import { colors } from "../theme/colors";
import { layout, typography } from "../theme/tokens";

type Props = {
  embedded?: boolean;
  visible: boolean;
  value: Date;
  onClose: () => void;
  onApply: (date: Date) => void;
  onAll?: () => void;
  minimumDate?: Date;
};

export function DateSelectionSheet({
  embedded,
  visible,
  value,
  onClose,
  onApply,
  onAll,
  minimumDate,
}: Props) {
  const [draft, setDraft] = useState(value);
  const [month, setMonth] = useState(new Date(value.getFullYear(), value.getMonth(), 1, 12));
  const stamp = value.getTime();
  useEffect(() => {
    if (visible) {
      const date = new Date(stamp);
      setDraft(date);
      setMonth(new Date(date.getFullYear(), date.getMonth(), 1, 12));
    }
  }, [visible, stamp]);
  const firstDay = (month.getDay() + 6) % 7;
  const total = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();

  function move(delta: number) {
    setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1, 12));
  }

  const content = (
    <>
      <View style={[layout.row, { justifyContent: "space-between" }]}>
        <AppButton
          label="‹"
          accessibilityLabel="Mês anterior"
          variant="ghost"
          onPress={() => move(-1)}
        />
        <Text
          style={[typography.name, { flex: 1, textAlign: "center", textTransform: "capitalize" }]}
        >
          {month.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}
        </Text>
        <AppButton
          label="›"
          accessibilityLabel="Próximo mês"
          variant="ghost"
          onPress={() => move(1)}
        />
      </View>
      <View style={styles.grid}>
        {["SEG", "TER", "QUA", "QUI", "SEX", "SÁB", "DOM"].map((day) => (
          <View key={day} style={styles.cell}>
            <Text style={typography.caption}>{day}</Text>
          </View>
        ))}
        {Array.from({ length: firstDay }, (_, i) => (
          <View key={`pad${i}`} style={styles.cell} />
        ))}
        {Array.from({ length: total }, (_, i) => {
          const date = new Date(month.getFullYear(), month.getMonth(), i + 1, 12);
          const selected = localDateKey(date) === localDateKey(draft);
          const disabled = !!minimumDate && localDateKey(date) < localDateKey(minimumDate);

          return (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={date.toLocaleDateString("pt-BR", {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              onPress={() => setDraft(date)}
              style={[styles.cell, selected && styles.selected, disabled && { opacity: 0.3 }]}
            >
              <Text style={[typography.body, selected && { color: colors.white }]}>{i + 1}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={typography.caption}>
        {draft.toLocaleDateString("pt-BR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        })}
      </Text>
      <View style={layout.row}>
        <AppButton
          label={onAll ? "Todas as datas" : "Cancelar"}
          onPress={onAll ?? onClose}
          style={{ flex: 1 }}
        />
        <AppButton
          label="Aplicar data"
          disabled={!!minimumDate && localDateKey(draft) < localDateKey(minimumDate)}
          variant="primary"
          onPress={() => onApply(draft)}
          style={{ flex: 1 }}
        />
      </View>
    </>
  );

  return embedded ? (
    visible ? (
      content
    ) : null
  ) : (
    <AppSheet visible={visible} title="Escolher data" onClose={onClose}>
      {content}
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: {
    width: "14.285714%",
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    borderRadius: 24,
  },
  selected: { backgroundColor: colors.primary },
});
