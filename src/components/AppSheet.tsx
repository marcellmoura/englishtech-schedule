import { PropsWithChildren } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppButton } from "./AppButton";
import { colors } from "../theme/colors";
import { radius, space, typography } from "../theme/tokens";

type Props = PropsWithChildren<{ visible: boolean; title: string; onClose: () => void }>;

export function AppSheet({ visible, title, onClose, children }: Props) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Fechar painel sem aplicar"
        />
        <SafeAreaView edges={["bottom"]} style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.handle} />
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={[typography.section, { flex: 1 }]}>
              {title}
            </Text>
            <AppButton label="Fechar" variant="ghost" onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            {children}
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.backdrop },
  sheet: {
    maxHeight: "90%",
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
  },
  handle: {
    width: 32,
    height: 4,
    borderRadius: 4,
    backgroundColor: colors.border,
    alignSelf: "center",
    marginTop: 10,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: space.page,
    paddingTop: 8,
  },
  content: { paddingHorizontal: space.page, paddingBottom: space.xl, gap: space.md },
});
