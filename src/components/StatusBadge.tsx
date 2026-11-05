import { Text, View, StyleSheet } from "react-native";
import { Lesson } from "../types/Lesson";
import { lessonStatusText } from "../utils/lessonPresentation";
import { colors } from "../theme/colors";
import { typography } from "../theme/tokens";

export function StatusBadge({ lesson }: { lesson: Lesson }) {
  const positive = lesson.status === "completed";
  const info = lesson.status === "scheduled" && !!lesson.replacesLessonId;
  const warning = lesson.status !== "scheduled" && !positive;

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: positive
            ? colors.successSurface
            : info
              ? colors.infoSurface
              : warning
                ? colors.warningSurface
                : colors.surface,
        },
      ]}
    >
      <Text
        style={[
          typography.caption,
          {
            color: positive
              ? colors.success
              : info
                ? colors.info
                : warning
                  ? colors.warning
                  : colors.textSecondary,
          },
        ]}
      >
        {info ? "Reposição · Agendada" : lessonStatusText(lesson)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
});
