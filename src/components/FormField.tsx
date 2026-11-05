import { TextInput, TextInputProps, View, Text, StyleSheet } from "react-native";
import { colors } from "../theme/colors";
import { layout, typography, space } from "../theme/tokens";

type Props = TextInputProps & { label: string; helper?: string; error?: string };

export function FormField({ label, helper, error, style, ...props }: Props) {
  return (
    <View style={styles.field}>
      <Text style={typography.name}>{label}</Text>
      <TextInput
        {...props}
        accessibilityLabel={props.accessibilityLabel ?? label}
        placeholderTextColor={colors.textSecondary}
        style={[layout.input, style]}
      />
      {error ? (
        <Text accessibilityRole="alert" style={[typography.caption, { color: colors.danger }]}>
          {error}
        </Text>
      ) : helper ? (
        <Text style={typography.caption}>{helper}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ field: { gap: space.sm } });
