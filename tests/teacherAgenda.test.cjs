const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { mountUI, nodes, textOf, flush } = require("./helpers/uiHarness.cjs");

function harness(lessons, cancel, result = async () => ({ success: true })) {
  let alert;
  const context = {
    lessons,
    isLoading: false,
    errorMessage: "",
    reloadLessons: async () => {},
    canRegisterResults: true,
    canCancelLessons: true,
    cancelLessonByTeacher: cancel,
    markLessonCompleted: (id) => result(id, "completed"),
    markStudentAbsent: (id) => result(id, "student-absent"),
  };
  const native = {
    Alert: {
      alert: (...args) => {
        alert = args;
      },
    },
    FlatList: "FlatList",
    Text: "Text",
    View: "View",
  };
  const mount = mountUI(
    path.resolve(__dirname, "../src/screens/TeacherAgendaScreen.tsx"),
    { route: { params: { userName: "Daniel" } } },
    {
      "../contexts/LessonsContext": { useLessons: () => context },
      "../components/AppHeader": { AppHeader: "AppHeader" },
      "../components/AgendaState": { AgendaState: "AgendaState" },
      __alert: native.Alert,
    },
  );

  return {
    render: mount.read,
    alert: () => alert,
    setAlert: (args) => {
      alert = args;
    },
  };
}

const lesson = (id, status = "scheduled", absenceType) => ({
  id,
  status,
  absenceType,
  startsAt: "2099-11-12T21:00:00.000Z",
  dateLabel: `Data ${id}`,
  time: "18:00 às 19:00",
  studentName: `Aluno ${id}`,
  title: "Aula",
});

const cancelButtons = (tree) =>
  nodes(tree).filter(
    (n) => n.type === "Pressable" && n.props.accessibilityLabel?.startsWith("Cancelar aula"),
  );

test("professor confirma a aula selecionada, pode voltar e não envia toques repetidos", async () => {
  let finish;
  const calls = [];
  const h = harness([lesson("first"), lesson("second")], (id) => {
    calls.push(id);

    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  let buttons = cancelButtons(h.render());
  assert.equal(buttons.length, 2);
  buttons[1].props.onPress();
  assert.match(h.alert()[1], /Aluno second.*Data second/);
  h.alert()[2][0].onPress();
  assert.equal(calls.length, 0);
  buttons[1].props.onPress();
  h.alert()[2][1].onPress();
  assert.deepEqual(calls, ["second"]);
  buttons = cancelButtons(h.render());
  assert.ok(buttons.every((b) => b.props.disabled));
  assert.match(textOf(buttons[1]), /Cancelando/);
  buttons[0].props.onPress();
  assert.equal(calls.length, 1);
  finish({ success: false, message: "Atualize sua agenda" });
  await flush();
  assert.match(textOf(h.render()), /Atualize sua agenda/);
  assert.ok(cancelButtons(h.render()).every((b) => !b.props.disabled));
});

test("cartões mostram classificação de ausências e cancelamento sem ação em aulas passadas ou com ocorrência", () => {
  const past = { ...lesson("past"), startsAt: "2000-01-01T21:00:00.000Z" };
  const h = harness(
    [
      lesson("next"),
      lesson("replacement", "absence-reported", "replacement"),
      lesson("counted", "absence-reported", "counted"),
      lesson("cancelled", "cancelled-by-teacher"),
      past,
    ],
    async () => ({ success: true }),
  );
  let tree = h.render();
  require("./helpers/uiHarness.cjs").button(tree, "Anteriores").props.onPress();
  tree = h.render();
  assert.equal(cancelButtons(tree).length, 1);
  require("./helpers/uiHarness.cjs").button(tree, "Próximas").props.onPress();
  tree = h.render();
  assert.match(textOf(tree), /Ausência informada — reposição pendente/);
  assert.match(textOf(tree), /Ausência informada — aula contabilizada/);
  assert.match(textOf(tree), /Cancelada pelo professor — reposição pendente/);
  assert.match(textOf(tree), /Data next/);
});

test("resultados só aparecem em aulas encerradas e enviam ID/status escolhidos após confirmar", async () => {
  const ended = (id) => ({
    ...lesson(id),
    startsAt: "2000-01-01T21:00:00Z",
    endsAt: "2000-01-01T22:00:00Z",
  });
  const calls = [];
  const h = harness(
    [lesson("future"), ended("old1"), ended("old2"), { ...ended("done"), status: "completed" }],
    async () => ({ success: true }),
    async (id, status) => {
      calls.push([id, status]);

      return { success: false, message: "Teste de erro" };
    },
  );
  require("./helpers/uiHarness.cjs").button(h.render(), "Anteriores").props.onPress();
  const buttons = nodes(h.render()).filter(
    (n) =>
      n.type === "Pressable" &&
      /^(Aula realizada|Aluno ausente),/.test(n.props.accessibilityLabel ?? ""),
  );
  assert.equal(buttons.length, 4);
  const absent = buttons.find((b) =>
    b.props.accessibilityLabel.startsWith("Aluno ausente, Aluno old2,"),
  );
  absent.props.onPress();
  assert.match(h.alert()[1], /Aluno old2.*Data old2/);
  h.alert()[2][0].onPress();
  assert.equal(calls.length, 0);
  absent.props.onPress();
  h.alert()[2][1].onPress();
  await flush();
  assert.deepEqual(calls, [["old2", "student-absent"]]);
  assert.match(textOf(h.render()), /Teste de erro/);
});
