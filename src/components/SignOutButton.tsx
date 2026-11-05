import { Alert } from "react-native";

import { useAuth } from "../contexts/AuthContext";
import { AppIconButton } from "./AppIconButton";

export function SignOutButton() {
  const { signOut, isSigningOut } = useAuth();

  async function handleSignOut() {
    const warning = await signOut();
    if (warning) {
      Alert.alert("Saída do aplicativo", warning);
    }
  }

  return (
    <AppIconButton
      icon="power"
      accessibilityLabel={isSigningOut ? "Saindo da conta" : "Sair da conta"}
      loading={isSigningOut}
      onPress={handleSignOut}
    />
  );
}
