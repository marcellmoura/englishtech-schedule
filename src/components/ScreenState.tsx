import { ActivityIndicator, Text, View } from "react-native";
import { AppButton } from "./AppButton";
import { typography } from "../theme/tokens";
import { colors } from "../theme/colors";

export function ScreenState({
  loading,
  error,
  empty,
  onRetry,
}: {
  loading?: boolean;
  error?: string;
  empty?: string;
  onRetry?: () => void;
}) {
  if (!loading && !error && !empty) {
    return null;
  }

  return (
    <View style={{ gap: 8, paddingVertical: 12 }}>
      {loading ? (
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          <ActivityIndicator color={colors.primary} />
          <Text style={typography.caption}>Carregando…</Text>
        </View>
      ) : error ? (
        <>
          <Text accessibilityRole="alert" style={[typography.caption, { color: colors.danger }]}>
            {error}
          </Text>
          {onRetry ? <AppButton label="Tentar novamente" onPress={onRetry} /> : null}
        </>
      ) : (
        <Text style={typography.caption}>{empty}</Text>
      )}
    </View>
  );
}
