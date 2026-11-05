import {
  createContext,
  PropsWithChildren,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
} from "react";
import { AppState } from "react-native";
import { useAuth } from "./AuthContext";
import { getNotifications } from "../services/notificationService";

type NotificationsState = { unreadCount: number | null; refresh: () => void };

const NotificationsContext = createContext<NotificationsState | undefined>(undefined);

export function NotificationsProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const token = session?.token;
  const [count, setCount] = useState<{ token: string; value: number } | null>(null);
  const refreshRef = useRef<() => void>(() => {});
  const refresh = useCallback(() => refreshRef.current(), []);

  useEffect(() => {
    let disposed = false;
    let controller: AbortController | undefined;
    let generation = 0;
    let active = AppState.currentState !== "background" && AppState.currentState !== "inactive";

    function cancel() {
      generation++;
      controller?.abort();
    }

    async function load() {
      if (!token || !active || disposed) {
        return;
      }
      cancel();
      const request = generation;
      controller = new AbortController();
      try {
        const page = await getNotifications(token, 0, controller.signal);
        if (!disposed && request === generation) {
          setCount({ token, value: page.unreadCount });
        }
      } catch {}
    }

    refreshRef.current = () => {
      void load();
    };
    void load();
    const timer = setInterval(() => {
      void load();
    }, 30_000);
    const subscription = AppState.addEventListener("change", (state) => {
      active = state === "active";
      if (active) {
        void load();
      } else {
        cancel();
      }
    });

    return () => {
      disposed = true;
      cancel();
      clearInterval(timer);
      subscription.remove();
      refreshRef.current = () => {};
    };
  }, [token]);

  return (
    <NotificationsContext.Provider
      value={{ unreadCount: count && count.token === token ? count.value : null, refresh }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationsContext);
  if (!context) {
    throw new Error("useNotifications deve ser usado dentro de NotificationsProvider.");
  }

  return context;
}
