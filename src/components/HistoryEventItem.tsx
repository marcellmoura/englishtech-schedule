import { Text, View, StyleSheet } from "react-native";
import { HistoryEvent } from "../types/History";
import { historyEventTitle } from "../services/historyService";
import { typography } from "../theme/tokens";
import { colors } from "../theme/colors";

const dateTime = (value: string) =>
  new Date(value).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

export function HistoryEventItem({ event }: { event: HistoryEvent }) {
  return (
    <View style={styles.event}>
      <Text style={typography.caption}>
        {dateTime(event.occurredAt)} · Por {event.actorName}
      </Text>
      <Text style={typography.name}>{historyEventTitle(event)}</Text>
      <Text style={typography.body}>
        {event.studentName} · {event.teacherName}
      </Text>
      <Text style={typography.caption}>Aula de origem: {dateTime(event.startsAt)}</Text>
      {event.replacementStartsAt ? (
        <Text style={typography.caption}>
          Reposição (horário atual): {dateTime(event.replacementStartsAt)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  event: {
    gap: 6,
    borderLeftWidth: 2,
    borderLeftColor: colors.border,
    paddingLeft: 16,
    marginVertical: 12,
    paddingVertical: 4,
  },
});
