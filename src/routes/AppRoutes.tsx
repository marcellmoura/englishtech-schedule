import { PeopleScreen } from "../screens/PeopleScreen";
import { AdminCancelLessonScreen } from "../screens/AdminCancelLessonScreen";
import { MonthlySummaryScreen } from "../screens/MonthlySummaryScreen";
import { NotificationsScreen } from "../screens/NotificationsScreen";
import { DefaultTheme, NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { useAuth } from "../contexts/AuthContext";
import { HistoryScreen } from "../screens/HistoryScreen";
import { AdminAgendaScreen } from "../screens/AdminAgendaScreen";
import { PendingReplacementsScreen } from "../screens/PendingReplacementsScreen";
import { ScheduleReplacementScreen } from "../screens/ScheduleReplacementScreen";
import { CreateLessonScreen } from "../screens/CreateLessonScreen";
import { EditLessonScreen } from "../screens/EditLessonScreen";
import { LessonDetailsScreen } from "../screens/LessonDetailsScreen";
import { LoginScreen } from "../screens/LoginScreen";
import { StudentAgendaScreen } from "../screens/StudentAgendaScreen";
import { TeacherAgendaScreen } from "../screens/TeacherAgendaScreen";
import { RootStackParamList } from "../types/navigation";

import { colors } from "../theme/colors";

const lightTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.surface,
    text: colors.text,
    border: colors.border,
  },
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export function AppRoutes() {
  const { session } = useAuth();
  const user = session?.user;

  return (
    <NavigationContainer theme={lightTheme}>
      <Stack.Navigator key={user?.id ?? "guest"} screenOptions={{ headerShown: false }}>
        {!user ? (
          <Stack.Screen name="Login" component={LoginScreen} />
        ) : user.role === "student" ? (
          <Stack.Group>
            <Stack.Screen
              name="StudentAgenda"
              component={StudentAgendaScreen}
              initialParams={{ userName: user.name }}
            />
            <Stack.Screen name="LessonDetails" component={LessonDetailsScreen} />
          </Stack.Group>
        ) : user.role === "teacher" ? (
          <Stack.Screen
            name="TeacherAgenda"
            component={TeacherAgendaScreen}
            initialParams={{ userName: user.name }}
          />
        ) : (
          <Stack.Group>
            <Stack.Screen
              name="AdminAgenda"
              component={AdminAgendaScreen}
              initialParams={{ userName: user.name }}
            />
            <Stack.Screen name="People" component={PeopleScreen} />
            <Stack.Screen name="History" component={HistoryScreen} />
            <Stack.Screen name="CreateLesson" component={CreateLessonScreen} />
            <Stack.Screen name="PendingReplacements" component={PendingReplacementsScreen} />
            <Stack.Screen name="ScheduleReplacement" component={ScheduleReplacementScreen} />
            <Stack.Screen name="AdminCancelLesson" component={AdminCancelLessonScreen} />
            <Stack.Screen name="EditLesson" component={EditLessonScreen} />
          </Stack.Group>
        )}
        {user ? (
          <Stack.Group>
            <Stack.Screen name="Notifications" component={NotificationsScreen} />
            <Stack.Screen name="MonthlySummary" component={MonthlySummaryScreen} />
          </Stack.Group>
        ) : null}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
