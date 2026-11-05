import { StyleSheet } from "react-native";
import { colors } from "./colors";

export const space = { xs: 4, sm: 8, md: 12, lg: 16, page: 20, xl: 24, xxl: 32 };
export const radius = { control: 10, surface: 12, sheet: 24 };

export const typography = StyleSheet.create({
  title: { fontSize: 28, lineHeight: 34, fontWeight: "700", color: colors.text },
  section: { fontSize: 18, lineHeight: 24, fontWeight: "600", color: colors.text },
  body: { fontSize: 16, lineHeight: 22, color: colors.text },
  name: { fontSize: 16, lineHeight: 22, fontWeight: "600", color: colors.text },
  caption: { fontSize: 13, lineHeight: 18, color: colors.textSecondary },
});

export const layout = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: space.page, paddingTop: space.sm, paddingBottom: space.xxl },
  section: { ...typography.section, marginTop: space.lg, marginBottom: space.sm },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.sm },
  surface: {
    backgroundColor: colors.surface,
    borderRadius: radius.surface,
    padding: space.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  input: {
    ...typography.body,
    minHeight: 48,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
});

export const agendaControls = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "stretch", gap: space.sm },
  leading: { flex: 2.5, minWidth: 0 },
  trailing: { flex: 1, minWidth: 0, paddingHorizontal: space.sm },
  shortcutGroup: { flexDirection: "row", alignItems: "stretch", gap: space.sm },
  wideShortcut: { flex: 1.5, minWidth: 0, paddingHorizontal: space.sm },
  shortcut: { flex: 1, minWidth: 0, paddingHorizontal: space.sm },
});
