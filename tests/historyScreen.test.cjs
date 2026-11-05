const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

function harness(getHistory) {
  const slots = [];
  let cursor = 0;
  let effect;
  let cleanup;
  let session = { token: "admin-a", user: { role: "admin" } };
  let lessonId;
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) {
        slots[index] = initial;
      }

      return [
        slots[index],
        (update) => {
          slots[index] = typeof update === "function" ? update(slots[index]) : update;
        },
      ];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in slots)) {
        slots[index] = { current: initial };
      }

      return slots[index];
    },
    useCallback: (callback) => callback,
    useEffect: (callback) => {
      effect = callback;
    },
  };
  const module = { exports: {} };
  const file = path.resolve(__dirname, "../src/screens/HistoryScreen.tsx");
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, {
    exports: module.exports,
    AbortController,
    require(name) {
      if (name === "react-native-safe-area-context") {
        return { SafeAreaView: "SafeAreaView" };
      }
      if (name === "../theme/tokens") {
        return { layout: {}, typography: {} };
      }

      if (name === "react") {
        return react;
      }
      if (name === "react-native") {
        return {
          ...Object.fromEntries(
            ["ActivityIndicator", "FlatList", "Pressable", "SafeAreaView", "Text", "View"].map(
              (x) => [x, x],
            ),
          ),
          StyleSheet: { create: (value) => value },
        };
      }
      if (name === "../contexts/LessonsContext") {
        return { useLessons: () => ({ lessons: [] }) };
      }
      if (name === "../contexts/AuthContext") {
        return { useAuth: () => ({ session }) };
      }
      if (name === "../services/historyService") {
        return { getHistory, historyEventTitle: () => "Aula realizada" };
      }
      if (name === "../services/api") {
        return { getApiErrorMessage: (error) => error.message };
      }
      if (name.startsWith("../components/")) {
        const component = name.split("/").at(-1);

        return { [component]: component };
      }
      if (name === "../theme/colors") {
        return { colors: {} };
      }

      return require(name);
    },
  });

  return {
    read() {
      cursor = 0;

      return module.exports.HistoryScreen({
        navigation: { goBack() {} },
        route: { params: { lessonId } },
      }).props.children.props;
    },
    run() {
      cleanup?.();
      cleanup = effect();
    },
    close() {
      cleanup?.();
    },
    session(value) {
      session = value;
    },
    filter(value) {
      lessonId = value;
    },
  };
}

function nodes(tree) {
  if (Array.isArray(tree)) {
    return tree.flatMap(nodes);
  }
  if (!tree || typeof tree !== "object") {
    return [];
  }

  return [tree, ...nodes(tree.props?.children)];
}

const flush = async () => {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
  }
};

const event = {
  id: "event",
  type: "lesson-completed",
  occurredAt: "2026-11-05T12:00:00Z",
  actorName: "Daniel",
  studentName: "Marcell",
  teacherName: "Daniel",
  startsAt: "2026-11-04T21:00:00Z",
};

test("histórico controla carregamento, vazio, falha e tentativa novamente", async () => {
  let fail = true;
  const h = harness(async () => {
    if (fail) {
      throw new Error("Sem rede");
    }

    return { events: [], nextOffset: null };
  });
  h.read();
  h.run();
  assert.equal(h.read().refreshing, true);
  await flush();
  assert.equal(h.read().refreshing, false);
  const retry = nodes(h.read().ListFooterComponent).find((n) => n.type === "AppButton");
  assert.ok(retry);
  fail = false;
  retry.props.onPress();
  await flush();
  assert.ok(h.read().ListEmptyComponent);
  h.close();
});

test("histórico carrega página seguinte sem duplicar e atualiza a primeira página", async () => {
  const offsets = [];
  const h = harness(async (_token, _id, offset) => {
    offsets.push(offset);

    return offset === 0
      ? { events: [event], nextOffset: 50 }
      : { events: [event, { ...event, id: "next" }], nextOffset: null };
  });
  h.read();
  h.run();
  await flush();
  const more = nodes(h.read().ListFooterComponent).find((n) => n.type === "AppButton");
  more.props.onPress();
  await flush();
  assert.equal(h.read().data.length, 2);
  assert.deepEqual(offsets, [0, 50]);
  h.read().onRefresh();
  await flush();
  assert.equal(h.read().data.length, 1);
  assert.ok(h.read().renderItem({ item: event }));
  h.close();
});

test("trocar aula ou sessão esconde lista anterior e cancela resposta atrasada", async () => {
  const requests = [];
  const h = harness(
    (token, id, offset, signal) =>
      new Promise((resolve) => requests.push({ token, id, signal, resolve })),
  );
  h.read();
  h.run();
  requests[0].resolve({ events: [event], nextOffset: null });
  await flush();
  assert.equal(h.read().data.length, 1);
  h.filter("other");
  assert.equal(h.read().data.length, 0);
  h.run();
  h.session({ token: "admin-b", user: { role: "admin" } });
  h.read();
  h.run();
  assert.equal(requests[1].signal.aborted, true);
  requests[1].resolve({ events: [event], nextOffset: null });
  await flush();
  assert.equal(h.read().data.length, 0);
  requests[2].resolve({ events: [{ ...event, id: "new-user" }], nextOffset: null });
  await flush();
  assert.equal(h.read().data[0].id, "new-user");
  h.close();
});
