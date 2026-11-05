import { Image, StyleSheet, Text, View } from "react-native";

import { colors } from "../theme/colors";

type Props = {
  compact?: boolean;
  variant?: "vertical" | "horizontal";
};

export function BrandLogo({ variant = "horizontal", compact = false }: Props) {
  const isVertical = variant === "vertical";

  return (
    <View
      accessible
      accessibilityLabel="EnglishTech Schedule"
      style={
        isVertical ? styles.vertical : compact ? { width: 148, height: 40 } : styles.horizontal
      }
    >
      {isVertical ? (
        <Image
          source={require("../../assets/branding/logo-transparente.png")}
          resizeMode="contain"
          style={styles.fullLogo}
        />
      ) : (
        <View style={[styles.brandRow, compact && { width: 148, height: 40 }]}>
          <Image
            source={require("../../assets/branding/logo-transparente-sem-texto.png")}
            resizeMode="contain"
            style={[styles.symbol, compact && { width: 32, height: 32 }]}
          />
          <Image
            source={require("../../assets/branding/logo-transparente-texto.png")}
            resizeMode="contain"
            style={[styles.wordmark, compact && { width: 112, height: 36 }]}
          />
        </View>
      )}
      {!compact ? <Text style={styles.subtitle}>Schedule</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  vertical: {
    alignItems: "center",
    flexShrink: 0,
    height: 122,
    width: 120,
  },
  horizontal: {
    alignItems: "center",
    flexShrink: 0,
    height: 58,
    width: 174,
  },
  brandRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 4,
    height: 44,
    width: 174,
  },
  fullLogo: {
    height: 104,
    width: 104,
  },
  symbol: {
    height: 44,
    width: 44,
  },
  wordmark: {
    height: 42,
    width: 126,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 2,
    lineHeight: 12,
    marginTop: 2,
    textTransform: "uppercase",
  },
});
