import { useNotifications } from "../contexts/NotificationsContext";
import { ReactNode } from "react";
import { View, Text, StyleSheet } from "react-native";
import { BrandLogo } from "./BrandLogo";
import { SignOutButton } from "./SignOutButton";
import { AppIconButton } from "./AppIconButton";
import { AppButton } from "./AppButton";
import { space, typography } from "../theme/tokens";

type Props = {
  title: string;
  subtitle?: string;
  userName?: string;
  onBack?: () => void;
  action?: ReactNode;
  disabled?: boolean;
  onNotifications?: () => void;
};

export function AppHeader({
  title,
  subtitle,
  userName,
  onBack,
  action,
  disabled,
  onNotifications,
}: Props) {
  const { unreadCount } = useNotifications();
  const hasUnread = unreadCount !== null && unreadCount > 0;

  return (
    <View style={styles.container}>
      <View style={styles.brandRow}>
        {onBack ? (
          <AppButton label="‹ Voltar" variant="ghost" onPress={onBack} disabled={disabled} />
        ) : (
          <BrandLogo compact />
        )}
        {userName ? (
          <View style={styles.account}>
            <Text style={typography.caption}>{userName}</Text>
            <View style={styles.accountActions}>
              {onNotifications ? (
                <AppIconButton
                  icon="bell"
                  badgeCount={unreadCount}
                  highlighted={hasUnread}
                  accessibilityLabel={
                    hasUnread ? `Avisos, ${unreadCount} não lidos` : "Abrir avisos"
                  }
                  onPress={onNotifications}
                />
              ) : null}
              <SignOutButton />
            </View>
          </View>
        ) : onBack ? (
          <BrandLogo compact />
        ) : null}
      </View>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      <View style={styles.titleRow}>
        <Text style={[typography.title, styles.title]}>{title}</Text>
        {action}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: space.md },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 8,
    minHeight: 44,
  },
  account: { alignItems: "flex-end", flexShrink: 1, gap: 8 },
  accountActions: { flexDirection: "row", alignItems: "center", gap: 12 },
  subtitle: { ...typography.caption, marginTop: 4, marginBottom: 4 },
  titleRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 12 },
  title: { flexGrow: 1, flexShrink: 1 },
});
