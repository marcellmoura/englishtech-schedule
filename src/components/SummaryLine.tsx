import { ReactNode } from "react";
import { View, Text, StyleSheet } from "react-native";
import { colors } from "../theme/colors";
import { typography } from "../theme/tokens";

type Props = { items: string[]; label: string; title?: string; action?: ReactNode };

export function SummaryLine({ items, label, title, action }: Props) {
  const metrics = (
    <View style={styles.metrics}>
      {items.map((item, index) => (
        <Text key={index} style={typography.caption}>
          {index ? "·  " : ""}
          {item}
        </Text>
      ))}
    </View>
  );

  return (
    <View accessibilityLabel={label} style={styles.container}>
      {title || action ? (
        <View style={styles.heading}>
          <View style={{ flex: 1, minWidth: 130, gap: 4 }}>
            {title ? <Text style={typography.name}>{title}</Text> : null}
            {metrics}
          </View>
          {action}
        </View>
      ) : (
        metrics
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
  },
  heading: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
