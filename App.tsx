import { Appearance } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AuthProvider } from "./src/contexts/AuthContext";
import { NotificationsProvider } from "./src/contexts/NotificationsContext";
import { LessonsProvider } from "./src/contexts/LessonsContext";
import { AppRoutes } from "./src/routes/AppRoutes";

Appearance.setColorScheme("light");

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <NotificationsProvider>
          <LessonsProvider>
            <StatusBar style="dark" />
            <AppRoutes />
          </LessonsProvider>
        </NotificationsProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
