const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { mountUI, nodes, button, flush } = require("./helpers/uiHarness.cjs");

const notice = {
  id: "n",
  title: "Ausência informada",
  message: "Teste",
  startsAt: "2099-11-05T21:00:00Z",
  createdAt: "2026-11-05T12:00:00Z",
  readAt: null,
};

test("avisos aguardam confirmação de leitura e recarregam sem toque duplicado", async () => {
  let finish;
  let calls = 0;
  let read = false;
  const h = mountUI(
    path.resolve(__dirname, "../src/screens/NotificationsScreen.tsx"),
    { navigation: { goBack() {} } },
    {
      "../contexts/NotificationsContext": { useNotifications: () => ({ refresh() {} }) },
      "../contexts/AuthContext": { useAuth: () => ({ session: { token: "t" } }) },
      "../components/AppHeader": { AppHeader: "AppHeader" },
      "../services/notificationService": {
        getNotifications: async () => ({
          notifications: [{ ...notice, readAt: read ? "2026-11-05T13:00:00Z" : null }],
          unreadCount: read ? 0 : 1,
          nextOffset: null,
        }),
        markNotificationRead: () => {
          calls++;

          return new Promise((resolve) => {
            finish = () => {
              read = true;
              resolve();
            };
          });
        },
      },
      "../services/api": { getApiErrorMessage: (e) => e.message },
    },
  );
  h.read();
  h.run();
  await flush();
  let list = h.read().props.children.props;
  const card = list.renderItem({ item: list.data[0] });
  const press = button(card, "Marcar como lido").props.onPress;
  press();
  press();
  assert.equal(calls, 1);
  assert.equal(list.data[0].readAt, null);
  finish();
  await flush();
  list = h.read().props.children.props;
  assert.ok(list.data[0].readAt);
  assert.equal(button(list.renderItem({ item: list.data[0] }), "Marcar como lido"), undefined);
  h.close();
});

test("aviso de edição mostra antes e novo horário em datas locais sem perder o conteúdo anterior", async () => {
  const { textOf } = require("./helpers/uiHarness.cjs");
  process.env.TZ = "America/Fortaleza";
  const changed = {
    ...notice,
    title: "Horário da aula alterado",
    endsAt: "2099-11-05T22:00:00Z",
    previousStartsAt: "2099-11-04T21:00:00Z",
    previousEndsAt: "2099-11-04T22:00:00Z",
  };
  const h = mountUI(
    path.resolve(__dirname, "../src/screens/NotificationsScreen.tsx"),
    { navigation: { goBack() {} } },
    {
      "../contexts/NotificationsContext": { useNotifications: () => ({ refresh() {} }) },
      "../contexts/AuthContext": { useAuth: () => ({ session: { token: "t" } }) },
      "../components/AppHeader": { AppHeader: "AppHeader" },
      "../services/notificationService": {
        getNotifications: async () => ({
          notifications: [changed],
          unreadCount: 1,
          nextOffset: null,
        }),
      },
      "../services/api": { getApiErrorMessage: (e) => e.message },
    },
  );
  h.read();
  h.run();
  await flush();
  const text = textOf(h.read());
  assert.match(text, /Antes:/);
  assert.match(text, /04\/11\/2099/);
  assert.match(text, /Novo horário:/);
  assert.match(text, /05\/11\/2099/);
  assert.match(text, /18:00 às 19:00/);
  h.close();
});

test("avisos distinguem visualmente leitura e mantêm identificação textual dos dois estados", async () => {
  const h = mountUI(
    path.resolve(__dirname, "../src/screens/NotificationsScreen.tsx"),
    { navigation: { goBack() {} } },
    {
      "../contexts/NotificationsContext": { useNotifications: () => ({ refresh() {} }) },
      "../contexts/AuthContext": { useAuth: () => ({ session: { token: "t" } }) },
      "../components/AppHeader": { AppHeader: "AppHeader" },
      "../services/notificationService": {
        getNotifications: async () => ({
          notifications: [notice, { ...notice, id: "read", readAt: "2026-11-05T13:00:00Z" }],
          unreadCount: 1,
          nextOffset: null,
        }),
      },
      "../services/api": { getApiErrorMessage: (e) => e.message },
    },
  );
  h.read();
  h.run();
  await flush();
  const list = h.read().props.children.props;
  const unread = list.renderItem({ item: list.data[0] });
  const read = list.renderItem({ item: list.data[1] });
  const unreadStyle = Object.assign({}, ...unread.props.style);
  const readStyle = Object.assign({}, ...read.props.style);
  assert.ok(unreadStyle.borderLeftWidth > readStyle.borderLeftWidth);
  const { textOf } = require("./helpers/uiHarness.cjs");
  assert.match(textOf(unread), /Não lido/);
  assert.match(textOf(read), /Lido/);
  h.close();
});
