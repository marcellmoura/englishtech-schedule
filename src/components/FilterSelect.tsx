import { useState } from "react";
import { Pressable, Text, TextInput, View, StyleSheet } from "react-native";
import { FilterOption } from "../utils/adminAgendaFilters";
import { colors } from "../theme/colors";
import { layout, typography } from "../theme/tokens";
import { AppSheet } from "./AppSheet";
import { AppButton } from "./AppButton";

type Props = {
  label: string;
  options: FilterOption[];
  value: string;
  onChange: (id: string) => void;
};

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");

export function FilterChoices({ label, options, value, onChange }: Props) {
  const [search, setSearch] = useState("");
  const filtered = options.filter(
    (option) => !option.id || normalize(option.label).includes(normalize(search.trim())),
  );

  return (
    <View style={{ gap: 8 }}>
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Buscar opção"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel={`Buscar ${label.toLocaleLowerCase("pt-BR")}`}
        autoCorrect={false}
        style={layout.input}
      />
      {filtered.map((item) => (
        <Pressable
          key={item.id || "all"}
          accessibilityRole="radio"
          accessibilityState={{ checked: item.id === value }}
          onPress={() => onChange(item.id)}
          style={[styles.option, item.id === value && { backgroundColor: colors.infoSurface }]}
        >
          <Text style={typography.body}>
            {item.label}
            {item.id === value ? " ✓" : ""}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function FilterSelect(props: Props) {
  const [visible, setVisible] = useState(false);
  const selected = props.options.find((option) => option.id === props.value);

  return (
    <View style={{ gap: 8 }}>
      <Text style={typography.caption}>{props.label}</Text>
      <AppButton
        label={`${selected?.label ?? "Seleção indisponível"} ▾`}
        accessibilityLabel={`${props.label}: ${selected?.label ?? "Seleção indisponível"}`}
        onPress={() => setVisible(true)}
      />
      <AppSheet
        visible={visible}
        title={`Selecionar ${props.label.toLocaleLowerCase("pt-BR")}`}
        onClose={() => setVisible(false)}
      >
        {visible ? (
          <FilterChoices
            {...props}
            onChange={(id) => {
              props.onChange(id);
              setVisible(false);
            }}
          />
        ) : null}
      </AppSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  option: {
    minHeight: 48,
    padding: 14,
    borderBottomWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
  },
});
