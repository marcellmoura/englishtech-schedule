import { StyleSheet, Text, StyleProp, TextStyle } from "react-native";
import { Lesson } from "../types/Lesson";
import { typography } from "../theme/tokens";

type Props = { lesson: Lesson; lessons: Lesson[]; textStyle?: StyleProp<TextStyle> };

export function LessonReplacementInfo({ lesson, lessons, textStyle }: Props) {
  const original = lessons.find((item) => item.id === lesson.replacesLessonId);
  const replacement = lessons.find((item) => item.id === lesson.replacementLessonId);
  if (!lesson.replacesLessonId && !lesson.replacementLessonId) {
    return null;
  }

  return (
    <>
      {lesson.replacesLessonId ? (
        <Text style={[styles.text, textStyle]}>
          Reposição da aula de{" "}
          {original ? `${original.dateLabel}, ${original.time}` : "origem vinculada"}.
        </Text>
      ) : null}
      {lesson.replacementLessonId ? (
        <Text style={[styles.text, textStyle]}>
          Reposição agendada
          {replacement
            ? `: ${replacement.dateLabel}, ${replacement.time}`
            : " em outra aula vinculada"}
          .
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  text: typography.caption,
});
