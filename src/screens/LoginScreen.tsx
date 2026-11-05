import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BrandLogo } from "../components/BrandLogo";
import { AppButton } from "../components/AppButton";
import { FormField } from "../components/FormField";
import { useAuth } from "../contexts/AuthContext";
import { getApiErrorMessage } from "../services/api";
import { colors } from "../theme/colors";
import { layout, typography } from "../theme/tokens";

export function LoginScreen() {
  const { signIn, sessionMessage } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const loginPending = useRef(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const canLogin = !isLoading && email.trim().length > 0 && password.length > 0;

  async function handleLogin() {
    if (!canLogin || loginPending.current) {
      return;
    }
    loginPending.current = true;
    setIsLoading(true);
    setErrorMessage("");
    try {
      await signIn(email, password);
    } catch (error) {
      setErrorMessage(getApiErrorMessage(error));
    } finally {
      loginPending.current = false;
      setIsLoading(false);
    }
  }

  return (
    <SafeAreaView style={layout.screen}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          bounces={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            layout.content,
            { flexGrow: 1, justifyContent: "center", gap: 24 },
          ]}
        >
          <View style={{ alignItems: "center" }}>
            <BrandLogo variant="vertical" />
          </View>
          <View style={{ gap: 8 }}>
            <Text style={typography.title}>Bem-vindo!</Text>
            <Text style={typography.body}>Acesse sua agenda de aulas.</Text>
          </View>
          <View style={{ gap: 16 }}>
            <FormField
              label="E-mail"
              value={email}
              editable={!isLoading}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="username"
              placeholder="nome@englishtech.com"
              onChangeText={(value) => {
                setEmail(value);
                setErrorMessage("");
              }}
            />
            <FormField
              label="Senha"
              value={password}
              editable={!isLoading}
              secureTextEntry
              textContentType="password"
              placeholder="Digite sua senha"
              onChangeText={(value) => {
                setPassword(value);
                setErrorMessage("");
              }}
            />
            {errorMessage || sessionMessage ? (
              <Text
                accessibilityRole="alert"
                style={[typography.caption, { color: colors.danger }]}
              >
                {errorMessage || sessionMessage}
              </Text>
            ) : null}
            <AppButton
              label={isLoading ? "Entrando…" : "Entrar"}
              variant="primary"
              disabled={!canLogin}
              loading={isLoading}
              onPress={handleLogin}
            />
          </View>
          <Text style={[typography.caption, { textAlign: "center" }]}>
            Esqueceu sua senha? Fale com o administrativo.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
