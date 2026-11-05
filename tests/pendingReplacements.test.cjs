const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { createLoader } = require("./helpers/loadTypeScript.cjs");
const { mountUI, nodes, button, textOf } = require("./helpers/uiHarness.cjs");

const { pendingReplacements } = createLoader({})(
  path.resolve(__dirname, "../src/utils/pendingReplacements.ts"),
);

const lesson = (id, status, extra = {}) => ({
  id,
  studentId: "s1",
  studentName: "João",
  teacherId: "t1",
  teacherName: "Daniel",
  dateLabel: `Data ${id}`,
  time: "18:00 às 19:00",
  title: "Aula",
  startsAt: "2000-01-01T21:00:00Z",
  status,
  ...extra,
});

const list = [
  lesson("absence", "absence-reported", { absenceType: "replacement" }),
  lesson("cancel", "cancelled-by-teacher", {
    studentName: "Bia",
    teacherName: "Clara",
    startsAt: "2099-01-01T21:00:00Z",
  }),
  lesson("linked", "absence-reported", { absenceType: "replacement", replacementLessonId: "next" }),
  lesson("counted", "absence-reported", { absenceType: "counted" }),
  lesson("done", "completed"),
  lesson("no-show", "student-absent"),
  lesson("scheduled", "scheduled"),
];

test("fila reúne pendências passadas/futuras e exclui agendadas, contabilizadas e resultados", () => {
  const before = JSON.stringify(list);
  assert.deepEqual(
    Array.from(pendingReplacements(list), (l) => l.id),
    ["absence", "cancel"],
  );
  assert.equal(JSON.stringify(list), before);
});

test("busca identifica aluno/professor sem diferenciar acentos e aceita vazio", () => {
  assert.deepEqual(
    Array.from(pendingReplacements(list, " joao "), (l) => l.id),
    ["absence"],
  );
  assert.deepEqual(
    Array.from(pendingReplacements(list, "CLARA"), (l) => l.id),
    ["cancel"],
  );
  assert.equal(pendingReplacements(list, "inexistente").length, 0);
  assert.equal(pendingReplacements([], "").length, 0);
});

test("nova ocorrência na reposição abre uma pendência sem reabrir a original", () => {
  const rows = [
    lesson("old", "cancelled-by-teacher", { replacementLessonId: "replacement" }),
    lesson("replacement", "cancelled-by-teacher", { replacesLessonId: "old" }),
  ];
  assert.deepEqual(
    Array.from(pendingReplacements(rows), (l) => l.id),
    ["replacement"],
  );
});

function harness() {
  const context = {
    lessons: list,
    isLoading: false,
    errorMessage: "",
    canManageLessons: true,
    reloadLessons: async () => {
      state.refreshes++;
    },
  };
  const state = { refreshes: 0, navigation: [] };
  const h = mountUI(
    path.resolve(__dirname, "../src/screens/PendingReplacementsScreen.tsx"),
    { navigation: { goBack() {}, navigate: (...args) => state.navigation.push(args) } },
    {
      "../contexts/LessonsContext": { useLessons: () => context },
      "../components/AppHeader": { AppHeader: "AppHeader" },
    },
  );

  return { context, state, read: () => h.read().props.children.props };
}

test("tela oferece agendamento/histórico da aula correta e mantém busca na atualização", async () => {
  const h = harness();
  let view = h.read();
  assert.equal(view.data.length, 2);
  nodes(view.ListHeaderComponent)
    .find((n) => n.type === "TextInput")
    .props.onChangeText("Clara");
  view = h.read();
  assert.equal(view.data.length, 1);
  assert.equal(view.data[0].id, "cancel");
  const card = view.renderItem({ item: view.data[0] });
  nodes(card)
    .find(
      (n) => n.type === "Pressable" && n.props.accessibilityLabel.startsWith("Agendar reposição"),
    )
    .props.onPress();
  assert.equal(h.state.navigation[0][0], "ScheduleReplacement");
  assert.equal(h.state.navigation[0][1].lessonId, "cancel");
  nodes(card)
    .find((n) => n.type === "Pressable" && n.props.accessibilityLabel.startsWith("Ver histórico"))
    .props.onPress();
  assert.equal(h.state.navigation[1][0], "History");
  assert.equal(h.state.navigation[1][1].lessonId, "cancel");
  await view.onRefresh();
  assert.equal(h.state.refreshes, 1);
  assert.equal(h.read().data[0].id, "cancel");
});

test("confirmação no Context retira aula da fila e limpar busca recupera as demais", () => {
  const h = harness();
  nodes(h.read().ListHeaderComponent)
    .find((n) => n.type === "TextInput")
    .props.onChangeText("João");
  assert.equal(h.read().data.length, 1);
  h.context.lessons = list.map((l) =>
    l.id === "absence" ? { ...l, replacementLessonId: "saved" } : l,
  );
  assert.equal(h.read().data.length, 0);
  assert.match(textOf(h.read().ListEmptyComponent), /Nenhuma pendência para esta busca/);
  button(h.read().ListHeaderComponent, "Limpar busca").props.onPress();
  assert.equal(h.read().data[0].id, "cancel");
});

test("erro/carregamento não viram ausência de pendências e falha permite repetir", () => {
  const h = harness();
  h.context.lessons = [];
  h.context.isLoading = true;
  assert.equal(h.read().ListEmptyComponent, undefined);
  h.context.isLoading = false;
  h.context.errorMessage = "Sem rede";
  assert.equal(h.read().ListEmptyComponent, undefined);
  assert.match(textOf(h.read().ListHeaderComponent), /Sem rede/);
  assert.ok(button(h.read().ListHeaderComponent, "Tentar novamente"));
  h.context.errorMessage = "";
  assert.match(textOf(h.read().ListEmptyComponent), /Nenhuma reposição pendente/);
});

test("gravação fica desabilitada durante consulta ou quando Context não permite gerenciar", () => {
  const h = harness();
  h.context.canManageLessons = false;
  const view = h.read();
  const card = view.renderItem({ item: view.data[0] });
  const action = nodes(card).find(
    (n) => n.type === "Pressable" && n.props.accessibilityLabel.startsWith("Agendar reposição"),
  );
  assert.equal(action.props.disabled, true);
});
