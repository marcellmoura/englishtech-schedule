const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { mountUI, flush } = require("./helpers/uiHarness.cjs");

test("contador atualiza no login, ao voltar e a cada 30s, suspende em segundo plano e ignora sessão antiga", async () => {
  let token = "a";
  let tick;
  let stateChange;
  let removed = 0;
  let cleared = 0;
  let calls = [];
  const h = mountUI(
    path.resolve(__dirname, "../src/contexts/NotificationsContext.tsx"),
    { children: null },
    {
      __component: "NotificationsProvider",
      __timers: {
        setInterval(fn, ms) {
          assert.equal(ms, 30000);
          tick = fn;

          return 1;
        },
        clearInterval() {
          cleared++;
        },
      },
      "react-native": {
        AppState: {
          currentState: "active",
          addEventListener(event, fn) {
            assert.equal(event, "change");
            stateChange = fn;

            return {
              remove() {
                removed++;
              },
            };
          },
        },
      },
      "./AuthContext": { useAuth: () => ({ session: { token } }) },
      "../services/notificationService": {
        getNotifications(t, offset, signal) {
          return new Promise((resolve, reject) => calls.push({ t, signal, resolve, reject }));
        },
      },
    },
  );
  const value = () => h.read().props.value;
  assert.equal(value().unreadCount, null);
  h.run();
  calls[0].resolve({ unreadCount: 2 });
  await flush();
  assert.equal(value().unreadCount, 2);
  tick();
  calls[1].reject(new Error("offline"));
  await flush();
  assert.equal(value().unreadCount, 2);
  stateChange("background");
  tick();
  assert.equal(calls.length, 2);
  stateChange("active");
  assert.equal(calls.length, 3);
  token = "b";
  assert.equal(value().unreadCount, null);
  h.run();
  assert.ok(calls[2].signal.aborted);
  calls[2].resolve({ unreadCount: 99 });
  await flush();
  assert.equal(value().unreadCount, null);
  calls[3].resolve({ unreadCount: 1 });
  await flush();
  assert.equal(value().unreadCount, 1);
  value().refresh();
  calls[4].resolve({ unreadCount: 0 });
  await flush();
  assert.equal(value().unreadCount, 0);
  h.close();
  assert.equal(removed, 2);
  assert.equal(cleared, 2);
});

test("cabeçalho mostra botão destacado com quantidade e mantém acesso claro sem novos avisos", () => {
  const { button } = require("./helpers/uiHarness.cjs");
  let unreadCount = 3;
  let opened = 0;
  const h = mountUI(
    path.resolve(__dirname, "../src/components/AppHeader.tsx"),
    {
      title: "Agenda",
      userName: "Ana",
      onNotifications() {
        opened++;
      },
    },
    {
      "../contexts/NotificationsContext": { useNotifications: () => ({ unreadCount }) },
      "./BrandLogo": { BrandLogo: "BrandLogo" },
      "./SignOutButton": { SignOutButton: "SignOutButton" },
    },
  );
  let control = button(h.read(), "Avisos, 3 não lidos");
  assert.ok(control);
  control.props.onPress();
  assert.equal(opened, 1);
  const styles = control.props.style({ pressed: false });
  assert.ok(styles.some((s) => s?.backgroundColor === "#72002E"));
  unreadCount = 0;
  assert.ok(button(h.read(), "Abrir avisos"));
  unreadCount = null;
  assert.ok(button(h.read(), "Abrir avisos"));
  h.close();
});

test("sino oculta contador vazio, limita número visual e mantém quantidade acessível completa", () => {
  const { nodes, textOf } = require("./helpers/uiHarness.cjs");
  const h = mountUI(path.resolve(__dirname, "../src/components/AppIconButton.tsx"), {
    icon: "bell",
    accessibilityLabel: "Abrir avisos",
    badgeCount: 0,
    onPress() {},
  });
  assert.equal(nodes(h.read()).filter((n) => n.type === "Text").length, 0);
  h.props({
    icon: "bell",
    accessibilityLabel: "Avisos, 120 não lidos",
    badgeCount: 120,
    onPress() {},
  });
  assert.equal(h.read().props.accessibilityLabel, "Avisos, 120 não lidos");
  assert.ok(textOf(h.read()).includes("99+"));
  h.close();
});

test("saída por ícone preserva ação autenticada e bloqueio durante encerramento", async () => {
  const { button } = require("./helpers/uiHarness.cjs");
  let pending = false;
  let calls = 0;
  const h = mountUI(
    path.resolve(__dirname, "../src/components/SignOutButton.tsx"),
    {},
    {
      "../contexts/AuthContext": {
        useAuth: () => ({
          isSigningOut: pending,
          async signOut() {
            calls++;

            return null;
          },
        }),
      },
    },
  );
  await button(h.read(), "Sair da conta").props.onPress();
  assert.equal(calls, 1);
  pending = true;
  const control = button(h.read(), "Saindo da conta");
  assert.equal(control.props.disabled, true);
  assert.equal(control.props.accessibilityState.busy, true);
  h.close();
});
