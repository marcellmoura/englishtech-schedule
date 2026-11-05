const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { mountUI, nodes, button } = require("./helpers/uiHarness.cjs");

function harness() {
  const today = new Date();
  today.setHours(18, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const original = {
    id: "today",
    startsAt: today.toISOString(),
    studentId: "s1",
    studentName: "Marcell",
    teacherId: "t1",
    teacherName: "Daniel",
    status: "scheduled",
    time: "18:00 às 19:00",
    dateLabel: "Hoje",
  };
  const context = {
    lessons: [
      original,
      {
        ...original,
        id: "tomorrow",
        startsAt: tomorrow.toISOString(),
        status: "cancelled-by-teacher",
        dateLabel: "Amanhã",
      },
    ],
    isLoading: false,
    errorMessage: "",
    canManageLessons: true,
    reloadLessons: async () => {
      state.reloads++;
    },
  };
  const state = { reloads: 0, navigation: [] };
  const mount = mountUI(
    path.resolve(__dirname, "../src/screens/AdminAgendaScreen.tsx"),
    {
      navigation: { navigate: (...args) => state.navigation.push(args) },
      route: { params: { userName: "Ana" } },
    },
    {
      "../contexts/LessonsContext": { useLessons: () => context },
      "../components/AppHeader": { AppHeader: "AppHeader" },
      "../components/AdminAgendaFilters": { AdminAgendaFilters: "AdminAgendaFilters" },
      "../components/AgendaState": { AgendaState: "AgendaState" },
    },
  );

  return { state, context, read: () => mount.read().props.children.props };
}

const filters = (props) =>
  nodes(props.ListHeaderComponent).find((n) => n.type === "AdminAgendaFilters");

test("tela abre em hoje, preserva filtros ao atualizar e ações usam a aula selecionada", async () => {
  const h = harness();
  let screen = h.read();
  assert.equal(screen.data[0].id, "today");
  const control = filters(screen);
  control.props.onChange({
    ...control.props.filters,
    dateMode: "all",
    status: "cancelled-by-teacher",
  });
  screen = h.read();
  assert.equal(screen.data[0].id, "tomorrow");
  await screen.onRefresh();
  assert.equal(h.read().data[0].id, "tomorrow");
  const card = screen.renderItem({ item: screen.data[0] });
  nodes(card)
    .find(
      (n) => n.type === "Pressable" && n.props.accessibilityLabel?.startsWith("Agendar reposição"),
    )
    .props.onPress();
  assert.equal(h.state.navigation[0][1].lessonId, "tomorrow");
  nodes(card)
    .find((n) => n.type === "Pressable" && n.props.accessibilityLabel?.startsWith("Ver histórico"))
    .props.onPress();
  assert.equal(h.state.navigation[1][1].lessonId, "tomorrow");
});

test("vazio filtrado permite recuperar todas as aulas; erro não vira vazio", () => {
  const h = harness();
  const control = filters(h.read());
  control.props.onChange({ ...control.props.filters, status: "completed" });
  let screen = h.read();
  assert.equal(screen.data.length, 0);
  button(screen.ListEmptyComponent, "Ver todas as aulas").props.onPress();
  assert.equal(filters(h.read()).props.filters.dateMode, "all");
  assert.equal(filters(h.read()).props.filters.status, "");
  h.context.errorMessage = "Sem rede";
  assert.equal(h.read().ListEmptyComponent, undefined);
});

test("atalho de reposições considera todas as datas e não herda filtros da agenda", () => {
  const h = harness();
  let view = h.read();
  assert.equal(view.data[0].id, "today");
  let shortcut = nodes(view.ListHeaderComponent).find(
    (n) =>
      n.type === "Pressable" &&
      n.props.accessibilityLabel === "Abrir todas as reposições pendentes",
  );
  assert.ok(shortcut);
  assert.match(require("./helpers/uiHarness.cjs").textOf(shortcut), /Reposições \(1\)/);
  const control = filters(view);
  control.props.onChange({ ...control.props.filters, status: "completed" });
  view = h.read();
  assert.equal(view.data.length, 0);
  shortcut = nodes(view.ListHeaderComponent).find(
    (n) =>
      n.type === "Pressable" &&
      n.props.accessibilityLabel === "Abrir todas as reposições pendentes",
  );
  shortcut.props.onPress();
  assert.equal(h.state.navigation[0][0], "PendingReplacements");
});

test("agenda mantém período ao atualizar e resumo filtrado difere da fila global de reposições", async () => {
  const { textOf } = require("./helpers/uiHarness.cjs");
  const key = (date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const h = harness();
  const start = new Date(h.context.lessons[0].startsAt);
  const end = new Date(h.context.lessons[1].startsAt);
  const outside = new Date(end);
  outside.setDate(end.getDate() + 1);
  h.context.lessons.push({
    ...h.context.lessons[1],
    id: "outside",
    startsAt: outside.toISOString(),
  });
  const control = filters(h.read());
  control.props.onChange({
    ...control.props.filters,
    dateMode: "range",
    fromDate: key(start),
    toDate: key(end),
    studentId: "s1",
  });
  assert.deepEqual(
    Array.from(h.read().data, (l) => l.id),
    ["today", "tomorrow"],
  );
  const summary = nodes(h.read().ListHeaderComponent).find(
    (n) => n.props?.accessibilityLabel === "Resumo da seleção",
  );
  assert.match(textOf(summary), /2 aulas/);
  assert.match(textOf(summary), /1 reposição pendente/);
  const shortcut = nodes(h.read().ListHeaderComponent).find(
    (n) => n.props?.accessibilityLabel === "Abrir todas as reposições pendentes",
  );
  assert.match(textOf(shortcut), /Reposições \(2\)/);
  await h.read().onRefresh();
  assert.equal(filters(h.read()).props.filters.dateMode, "range");
  assert.equal(h.read().data.length, 2);
  h.context.lessons[0] = { ...h.context.lessons[0], status: "completed" };
  assert.match(
    textOf(
      nodes(h.read().ListHeaderComponent).find(
        (n) => n.props?.accessibilityLabel === "Resumo da seleção",
      ),
    ),
    /1 contabilizada/,
  );
});
