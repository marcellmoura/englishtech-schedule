import { api } from "./api";

export type InternalNotification = {
  id: string;
  lessonId: string;
  title: string;
  message: string;
  startsAt: string;
  endsAt?: string;
  previousStartsAt?: string;
  previousEndsAt?: string;
  createdAt: string;
  readAt: string | null;
};

export type NotificationPage = {
  notifications: InternalNotification[];
  unreadCount: number;
  nextOffset: number | null;
};

const date = (v: unknown) => typeof v === "string" && Number.isFinite(Date.parse(v));

function scheduleValid(item: InternalNotification) {
  if (
    item.endsAt !== undefined &&
    (!date(item.endsAt) || Date.parse(item.endsAt) <= Date.parse(item.startsAt))
  ) {
    return false;
  }
  if (item.previousStartsAt === undefined && item.previousEndsAt === undefined) {
    return true;
  }

  return (
    date(item.previousStartsAt) &&
    date(item.previousEndsAt) &&
    !!item.endsAt &&
    Date.parse(item.previousEndsAt!) > Date.parse(item.previousStartsAt!)
  );
}

export async function getNotifications(
  token: string,
  offset = 0,
  signal?: AbortSignal,
): Promise<NotificationPage> {
  const { data } = await api.get<unknown>("/notifications", {
    params: { offset },
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  if (!data || typeof data !== "object") {
    throw new Error("Lista de avisos inválida.");
  }
  const page = data as NotificationPage;
  if (
    !Array.isArray(page.notifications) ||
    !page.notifications.every(
      (item) =>
        item &&
        [item.id, item.lessonId, item.title, item.message].every(
          (v) => typeof v === "string" && !!v,
        ) &&
        date(item.startsAt) &&
        date(item.createdAt) &&
        scheduleValid(item) &&
        (item.readAt === null || date(item.readAt)),
    ) ||
    !Number.isInteger(page.unreadCount) ||
    page.unreadCount < 0 ||
    !(page.nextOffset === null || page.nextOffset === offset + 50)
  ) {
    throw new Error("Lista de avisos inválida.");
  }

  return page;
}

export async function markNotificationRead(token: string, id: string) {
  const { data } = await api.post(
    `/notifications/${encodeURIComponent(id)}/read`,
    {},
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (data?.id !== id || !date(data?.readAt)) {
    throw new Error("Não foi possível confirmar a leitura. Atualize os avisos.");
  }
}
