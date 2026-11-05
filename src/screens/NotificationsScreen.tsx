import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import axios from "axios";
import { useNotifications } from "../contexts/NotificationsContext";
import { useAuth } from "../contexts/AuthContext";
import {
  getNotifications,
  InternalNotification,
  markNotificationRead,
} from "../services/notificationService";
import { getApiErrorMessage } from "../services/api";
import { AppHeader } from "../components/AppHeader";
import { AppButton } from "../components/AppButton";
import { ScreenState } from "../components/ScreenState";
import { layout, typography } from "../theme/tokens";
import { RootStackParamList } from "../types/navigation";
import { colors } from "../theme/colors";

type Props = NativeStackScreenProps<RootStackParamList, "Notifications">;

const formatDate = (value: string) =>
  new Date(value).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

function formatSchedule(start: string, end?: string) {
  if (!end) {
    return formatDate(start);
  }
  const date = new Date(start);
  const finish = new Date(end);

  return date.toDateString() === finish.toDateString()
    ? `${formatDate(start)} às ${finish.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false })}`
    : `${formatDate(start)} até ${formatDate(end)}`;
}

export function NotificationsScreen({ navigation }: Props) {
  const { refresh: refreshCount } = useNotifications();
  const { session } = useAuth();
  const token = session?.token;
  const currentToken = useRef(token);
  currentToken.current = token;
  const [items, setItems] = useState<InternalNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [owner, setOwner] = useState<string>();
  const sequence = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const pending = useRef(false);
  const failedOffset = useRef(0);

  const load = useCallback(
    async (offset = 0) => {
      const request = ++sequence.current;
      abort.current?.abort();
      if (!token) {
        setItems([]);
        setLoading(false);

        return;
      }
      const controller = new AbortController();
      abort.current = controller;
      failedOffset.current = offset;
      setLoading(true);
      setError("");
      try {
        const page = await getNotifications(token, offset, controller.signal);
        if (request !== sequence.current) {
          return;
        }
        setOwner(token);
        setItems((current) =>
          offset === 0
            ? page.notifications
            : [
                ...current,
                ...page.notifications.filter(
                  (item) => !current.some((existing) => existing.id === item.id),
                ),
              ],
        );
        setUnread(page.unreadCount);
        setNextOffset(page.nextOffset);
      } catch (failure) {
        if (request === sequence.current && !axios.isCancel(failure)) {
          setError(getApiErrorMessage(failure, "agenda"));
        }
      } finally {
        if (request === sequence.current) {
          setLoading(false);
        }
      }
    },
    [token],
  );

  useEffect(() => {
    mounted.current = true;
    void load();

    return () => {
      mounted.current = false;
      sequence.current++;
      abort.current?.abort();
    };
  }, [load]);

  async function read(id: string) {
    if (!token || pending.current || !mounted.current) {
      return;
    }
    pending.current = true;
    setSaving(id);
    setError("");
    try {
      await markNotificationRead(token, id);
      if (mounted.current && currentToken.current === token) {
        refreshCount();
        await load();
      }
    } catch (failure) {
      if (mounted.current && currentToken.current === token) {
        setError(getApiErrorMessage(failure, "agenda"));
      }
    } finally {
      pending.current = false;
      if (mounted.current && currentToken.current === token) {
        setSaving(null);
      }
    }
  }

  return (
    <SafeAreaView style={layout.screen}>
      <FlatList
        data={owner === token ? items : []}
        keyExtractor={(item) => item.id}
        refreshing={loading}
        onRefresh={() => void load()}
        contentContainerStyle={layout.content}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <AppHeader title="Avisos" onBack={() => navigation.goBack()} />
            <Text style={typography.caption}>
              Atualizações das suas aulas. Puxe para atualizar.
            </Text>
            {!loading && !error ? (
              <Text style={typography.name}>
                {unread === 1 ? "1 não lido" : `${unread} não lidos`}
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          !loading && !error ? (
            <ScreenState empty="Nenhum aviso recebido. Novas aulas, alterações e ocorrências aparecerão aqui." />
          ) : undefined
        }
        renderItem={({ item }) => (
          <View
            style={[
              layout.surface,
              {
                gap: 8,
                marginTop: 12,
                borderLeftWidth: item.readAt ? 1 : 3,
                borderLeftColor: item.readAt ? colors.border : colors.primary,
              },
            ]}
          >
            <Text
              style={[
                typography.caption,
                { color: item.readAt ? colors.textSecondary : colors.primary },
              ]}
            >
              {item.readAt ? "Lido" : "Não lido"} · {formatDate(item.createdAt)}
            </Text>
            <Text style={[typography.name, { fontWeight: item.readAt ? "500" : "600" }]}>
              {item.title}
            </Text>
            <Text style={typography.body}>{item.message}</Text>
            {item.previousStartsAt ? (
              <Text style={typography.caption}>
                Antes: {formatSchedule(item.previousStartsAt, item.previousEndsAt)}
              </Text>
            ) : null}
            <Text style={typography.caption}>
              {item.previousStartsAt ? "Novo horário" : "Aula"}:{" "}
              {formatSchedule(item.startsAt, item.endsAt)}
            </Text>
            {!item.readAt ? (
              <AppButton
                label="Marcar como lido"
                disabled={saving !== null}
                loading={saving === item.id}
                onPress={() => void read(item.id)}
              />
            ) : null}
          </View>
        )}
        ListFooterComponent={
          <View style={{ marginTop: 16, gap: 12 }}>
            <ScreenState
              loading={loading}
              error={error}
              onRetry={() => void load(failedOffset.current)}
            />
            {!loading && !error && nextOffset !== null ? (
              <AppButton label="Carregar mais" onPress={() => void load(nextOffset)} />
            ) : null}
          </View>
        }
      />
    </SafeAreaView>
  );
}
