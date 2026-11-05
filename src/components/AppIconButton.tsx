import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { colors } from "../theme/colors";

type Props = {
  icon: "bell" | "power";
  accessibilityLabel: string;
  onPress: () => void;
  badgeCount?: number | null;
  highlighted?: boolean;
  loading?: boolean;
  disabled?: boolean;
};

export function AppIconButton({
  icon,
  accessibilityLabel,
  onPress,
  badgeCount,
  highlighted = false,
  loading = false,
  disabled = false,
}: Props) {
  const blocked = disabled || loading;
  const foreground = highlighted ? colors.white : colors.primary;
  const showBadge = badgeCount != null && badgeCount > 0;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: blocked, busy: loading }}
      disabled={blocked}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        highlighted && styles.highlighted,
        blocked && styles.disabled,
        pressed && !blocked && styles.pressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : (
        <Svg
          width={23}
          height={23}
          viewBox="0 0 24 24"
          fill="none"
          stroke={foreground}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          accessible={false}
        >
          {icon === "bell" ? (
            <>
              <Path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
              <Path d="M10 21h4M12 2V1" />
            </>
          ) : (
            <>
              <Path d="M12 2v9" />
              <Path d="M6.3 4.9a9 9 0 1 0 11.4 0" />
            </>
          )}
        </Svg>
      )}
      {showBadge ? (
        <View pointerEvents="none" style={styles.badge}>
          <Text style={styles.badgeText} maxFontSizeMultiplier={1.5}>
            {badgeCount > 99 ? "99+" : badgeCount}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  highlighted: { backgroundColor: colors.primary, borderColor: colors.primary },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.45 },
  badge: {
    position: "absolute",
    top: -5,
    right: -5,
    minWidth: 21,
    minHeight: 21,
    paddingHorizontal: 4,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.background,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    color: colors.white,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
    textAlign: "center",
  },
});
