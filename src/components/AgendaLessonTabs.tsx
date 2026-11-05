import { View } from "react-native";
import { AppButton } from "./AppButton";
import { layout } from "../theme/tokens";

type Props = { value: "upcoming" | "previous"; onChange: (value: "upcoming" | "previous") => void };

export function AgendaLessonTabs({ value, onChange }: Props) {
  return (
    <View style={[layout.row, { marginBottom: 8 }]}>
      <AppButton
        label="Próximas"
        variant={value === "upcoming" ? "primary" : "secondary"}
        accessibilityState={{ selected: value === "upcoming" }}
        style={{ flex: 1 }}
        onPress={() => onChange("upcoming")}
      />
      <AppButton
        label="Anteriores"
        variant={value === "previous" ? "primary" : "secondary"}
        accessibilityState={{ selected: value === "previous" }}
        style={{ flex: 1 }}
        onPress={() => onChange("previous")}
      />
    </View>
  );
}
