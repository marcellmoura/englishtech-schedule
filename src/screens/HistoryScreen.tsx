import { HistoryFiltersPanel, emptyHistoryFilters } from "../components/HistoryFiltersPanel";
import { useLessons } from "../contexts/LessonsContext";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "../components/AppHeader";
import { AppButton } from "../components/AppButton";
import { HistoryEventItem } from "../components/HistoryEventItem";
import { layout, typography } from "../theme/tokens";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import axios from "axios";
import { useAuth } from "../contexts/AuthContext";
import { getHistory, historyEventTitle } from "../services/historyService";
import { getApiErrorMessage } from "../services/api";
import { HistoryEvent } from "../types/History";
import { RootStackParamList } from "../types/navigation";
import { colors } from "../theme/colors";

type Props = NativeStackScreenProps<RootStackParamList, "History">;

export function HistoryScreen({ navigation, route }: Props) {
  const { session } = useAuth();
  const token = session?.token;
  const { lessons } = useLessons();
  const [filters, setFilters] = useState(emptyHistoryFilters);
  const filterKey = JSON.stringify(filters);
  const lessonId = route.params.lessonId;
  const [events, setEvents] = useState<HistoryEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [ownerKey, setOwnerKey] = useState<string>();
  const sequence = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const failedOffset = useRef(0);

  const load = useCallback(
    async (offset = 0) => {
      const request = ++sequence.current;
      controller.current?.abort();
      if (!token) {
        setEvents([]);
        setIsLoading(false);

        return;
      }
      const abort = new AbortController();
      controller.current = abort;
      failedOffset.current = offset;
      setIsLoading(true);
      setError("");
      if (offset === 0) {
        setEvents([]);
        setNextOffset(null);
      }
      try {
        const page = await getHistory(token, lessonId, offset, abort.signal, filters);
        if (request !== sequence.current) {
          return;
        }
        setOwnerKey(`${token}:${lessonId ?? ""}:${filterKey}`);
        setEvents((current) =>
          offset === 0
            ? page.events
            : [
                ...current,
                ...page.events.filter((event) => !current.some((item) => item.id === event.id)),
              ],
        );
        setNextOffset(page.nextOffset);
      } catch (failure) {
        if (request === sequence.current && !axios.isCancel(failure)) {
          setError(getApiErrorMessage(failure, "agenda"));
        }
      } finally {
        if (request === sequence.current) {
          setIsLoading(false);
        }
      }
    },
    [token, lessonId, filterKey],
  );
  useEffect(() => {
    void load();

    return () => {
      sequence.current++;
      controller.current?.abort();
    };
  }, [load]);
  const visibleEvents = ownerKey === `${token}:${lessonId ?? ""}:${filterKey}` ? events : [];

  return (
    <SafeAreaView style={layout.screen}>
      <FlatList
        data={visibleEvents}
        keyExtractor={(item) => item.id}
        contentContainerStyle={layout.content}
        refreshing={isLoading}
        onRefresh={() => void load()}
        ListHeaderComponent={
          <View>
            <AppHeader
              title={lessonId ? "Histórico da aula" : "Histórico"}
              onBack={() => navigation.goBack()}
            />
            <Text style={typography.caption}>Registros mais recentes primeiro.</Text>
            <HistoryFiltersPanel lessons={lessons} filters={filters} onChange={setFilters} />
          </View>
        }
        ListEmptyComponent={
          !isLoading && !error ? (
            <Text style={styles.description}>
              Nenhuma ocorrência registrada{lessonId ? " para esta aula" : ""}.
            </Text>
          ) : undefined
        }
        renderItem={({ item }) => <HistoryEventItem event={item} />}
        ListFooterComponent={
          <View style={{ gap: 12, marginTop: 16 }}>
            <Text style={typography.caption}>
              Nomes e horários das reposições refletem os dados atuais. Apenas eventos registrados
              são exibidos.
            </Text>
            {isLoading ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : null}
            {error ? (
              <View>
                <Text accessibilityRole="alert" style={styles.description}>
                  {error}
                </Text>
                <AppButton
                  label="Tentar novamente"
                  onPress={() => void load(failedOffset.current)}
                />
              </View>
            ) : !isLoading && nextOffset !== null ? (
              <AppButton label="Carregar mais" onPress={() => void load(nextOffset)} />
            ) : null}
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ description: typography.caption, loading: { marginTop: 12 } });
