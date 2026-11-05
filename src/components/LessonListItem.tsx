import { ReactNode } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Lesson } from "../types/Lesson";
import { StatusBadge } from "./StatusBadge";
import { LessonReplacementInfo } from "./LessonReplacementInfo";
import { colors } from "../theme/colors";
import { radius, typography } from "../theme/tokens";

type Props = {
  lesson: Lesson;
  lessons: Lesson[];
  audience: "student" | "teacher" | "admin";
  children?: ReactNode;
  onPress?: () => void;
  highlighted?: boolean;
};

export function LessonListItem({
  lesson,
  lessons,
  audience,
  children,
  onPress,
  highlighted,
}: Props) {
  const secondaryText = highlighted ? { color: colors.infoSurface } : undefined;
  const primaryText = highlighted ? { color: colors.white } : undefined;
  const content = (
    <View
      style={[
        styles.row,
        audience !== "admin" && styles.personalRow,
        highlighted && styles.highlighted,
      ]}
    >
      <View style={styles.hour}>
        <Text style={[typography.name, primaryText]}>{lesson.time.slice(0, 5)}</Text>
        <Text style={[typography.caption, secondaryText]}>
          {lesson.endsAt
            ? new Date(lesson.endsAt).toLocaleTimeString("pt-BR", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
              })
            : lesson.time.slice(-5)}
        </Text>
      </View>
      <View style={[styles.detail, highlighted && { borderLeftColor: colors.accent }]}>
        <Text style={[typography.name, primaryText]}>
          {audience === "student" ? lesson.teacherName : (lesson.studentName ?? "Aluno")}
        </Text>
        {audience === "admin" ? (
          <Text style={[typography.caption, secondaryText]}>{lesson.teacherName}</Text>
        ) : null}
        <Text style={[typography.caption, secondaryText]}>{lesson.dateLabel}</Text>
        <StatusBadge lesson={lesson} />
        {!lesson.replacesLessonId && !lesson.replacementLessonId ? (
          <Text style={[typography.caption, secondaryText]}>{lesson.title}</Text>
        ) : null}
        <LessonReplacementInfo lesson={lesson} lessons={lessons} textStyle={secondaryText} />
        {onPress ? (
          <Text
            style={[typography.caption, { color: highlighted ? colors.white : colors.primary }]}
          >
            Ver detalhes ›
          </Text>
        ) : null}
        {children}
      </View>
    </View>
  );

  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Detalhes da aula de ${lesson.dateLabel}, ${lesson.time}`}
      onPress={onPress}
      style={({ pressed }) => pressed && { opacity: 0.7 }}
    >
      {content}
    </Pressable>
  ) : (
    content
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 12, paddingVertical: 16 },
  personalRow: { paddingHorizontal: 12 },
  highlighted: { backgroundColor: colors.primary, borderRadius: radius.surface },
  hour: { width: 54, flexShrink: 0 },
  detail: {
    flex: 1,
    minWidth: 0,
    gap: 6,
    borderLeftWidth: 2,
    borderLeftColor: colors.border,
    paddingLeft: 16,
  },
});
