const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { mountUI, nodes, button, textOf, flush } = require("./helpers/uiHarness.cjs");

const lesson = {
  id: "target",
  studentName: "Marcell",
  teacherName: "Daniel",
  dateLabel: "05/11/2099",
  time: "18:00 às 19:00",
  status: "scheduled",
  startsAt: "2099-11-05T21:00:00Z",
};

function fixture(write, overrides = {}) {
  let returned = 0;
  const h = mountUI(
    path.resolve(__dirname, "../src/screens/AdminCancelLessonScreen.tsx"),
    {
      route: { params: { lessonId: "target" } },
      navigation: {
        goBack() {
          returned++;
        },
      },
    },
    {
      "../contexts/AuthContext": { useAuth: () => ({ session: { token: "admin" } }) },
      "../contexts/LessonsContext": {
        useLessons: () => ({
          lessons: [lesson],
          isLoading: false,
          errorMessage: "",
          canManageLessons: true,
          reloadLessons: async () => {},
          cancelLessonByAdmin: write,
          ...overrides,
        }),
      },
      "../components/AppHeader": { AppHeader: "AppHeader" },
    },
  );
  h.read();
  h.run();

  return { h, tree: () => h.read(), returned: () => returned };
}

test("tela exige motivo, mostra aula correta e só volta após confirmar API, bloqueando duplicação", async () => {
  const calls = [];
  let finish;
  const f = fixture((...args) => {
    calls.push(args);

    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  assert.match(textOf(f.tree()), /Marcell.*Daniel/);
  assert.equal(button(f.tree(), "Confirmar cancelamento").props.disabled, true);
  button(f.tree(), "Cancelamento pelo professor").props.onPress();
  const confirm = button(f.tree(), "Confirmar cancelamento").props.onPress;
  confirm();
  confirm();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ["target", "teacher-cancellation"]);
  assert.equal(f.returned(), 0);
  assert.equal(button(f.tree(), "Confirmar cancelamento").props.disabled, true);
  finish({ success: true });
  await flush();
  assert.equal(f.returned(), 1);
  f.h.close();
});

test("falha mantém motivo e tela; desmontagem ignora navegação de resposta tardia", async () => {
  let finish;
  const f = fixture(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  button(f.tree(), "Ausência informada pelo aluno").props.onPress();
  button(f.tree(), "Confirmar cancelamento").props.onPress();
  finish({ success: false, message: "Conflito na API" });
  await flush();
  assert.equal(f.returned(), 0);
  assert.match(textOf(f.tree()), /Conflito na API/);
  assert.ok(button(f.tree(), "✓ Ausência informada pelo aluno"));
  button(f.tree(), "Confirmar cancelamento").props.onPress();
  f.h.close();
  finish({ success: true });
  await flush();
  assert.equal(f.returned(), 0);
});

test("aula passada ou com ocorrência não permite enviar cancelamento", () => {
  for (const unavailable of [
    { ...lesson, startsAt: "2000-01-01T10:00:00Z" },
    { ...lesson, status: "completed" },
  ]) {
    const f = fixture(
      () => {
        throw new Error("não deve chamar");
      },
      { lessons: [unavailable] },
    );
    assert.equal(button(f.tree(), "Confirmar cancelamento").props.disabled, true);
    assert.match(textOf(f.tree()), /já começou ou possui ocorrência/);
    f.h.close();
  }
});
