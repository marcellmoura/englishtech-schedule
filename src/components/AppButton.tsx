import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  ViewStyle,
  StyleProp,
  AccessibilityState,
} from "react-native";
import { colors } from "../theme/colors";
import { radius, typography } from "../theme/tokens";

type Props = {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger" | "onPrimary";
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityState?: AccessibilityState;
};

export function AppButton({
  label,
  onPress,
  variant = "secondary",
  disabled = false,
  loading = false,
  accessibilityLabel,
  style,
  accessibilityState,
}: Props) {
  const blocked = disabled || loading;
  const foreground =
    variant === "primary" ? colors.white : variant === "danger" ? colors.danger : colors.primary;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ ...accessibilityState, disabled: blocked, busy: loading }}
      disabled={blocked}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        blocked && { opacity: 0.45 },
        pressed && !blocked && { opacity: 0.75 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={foreground} /> : null}
      <Text style={[styles.text, { color: foreground }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.control,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { ...typography.body, fontSize: 15, fontWeight: "600", textAlign: "center", flexShrink: 1 },
  primary: { backgroundColor: colors.primary },
  secondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  onPrimary: { backgroundColor: colors.infoSurface },
  ghost: { backgroundColor: "transparent", paddingHorizontal: 8 },
  danger: { backgroundColor: colors.dangerSurface },
});
