const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { mountUI, nodes, button, textOf, flush } = require("./helpers/uiHarness.cjs");

test("formulário mantém dados, bloqueia repetição, informa erro e só volta após confirmação", async () => {
  let finish;
  const calls = [];
  let backs = 0;
  const h = mountUI(
    path.resolve(__dirname, "../src/components/LessonForm.tsx"),
    {
      title: "Editar aula",
      description: "Teste",
      submitLabel: "Salvar",
      teacherName: "Daniel",
      studentName: "Marcell",
      initialDate: new Date(2099, 10, 12, 18),
      onSubmit: (input) => {
        calls.push(input);

        return new Promise((resolve) => {
          finish = resolve;
        });
      },
      onBack: () => {
        backs++;
      },
    },
    {
      "./AppHeader": { AppHeader: "AppHeader" },
      "./AppSheet": { AppSheet: "AppSheet" },
      "./DateSelectionSheet": { DateSelectionSheet: "DateSelectionSheet" },
    },
  );
  h.read();
  h.run();
  nodes(h.read())
    .find((n) => n.type === "TextInput" && n.props.accessibilityLabel === "Data da aula")
    .props.onChangeText("13112099");
  nodes(h.read())
    .find((n) => n.type === "TextInput" && n.props.accessibilityLabel === "Horário de início")
    .props.onChangeText("2300");
  const press = button(h.read(), "Salvar").props.onPress;
  press();
  press();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].date, "13/11/2099");
  assert.equal(calls[0].time, "23:00");
  assert.equal(button(h.read(), "Salvando…").props.disabled, true);
  finish({ success: false, message: "Conflito de horário" });
  await flush();
  assert.equal(backs, 0);
  assert.match(textOf(h.read()), /Conflito de horário/);
  button(h.read(), "Salvar").props.onPress();
  finish({ success: true });
  await flush();
  assert.equal(backs, 1);
  h.close();
});

test("login compartilhado preserva credenciais, tratamento de erro e bloqueio de envio repetido", async () => {
  let finish;
  const calls = [];
  const h = mountUI(
    path.resolve(__dirname, "../src/screens/LoginScreen.tsx"),
    {},
    {
      "../contexts/AuthContext": {
        useAuth: () => ({
          signIn: (email, password) => {
            calls.push([email, password]);

            return new Promise((resolve, reject) => {
              finish = reject;
            });
          },
        }),
      },
      "../services/api": { getApiErrorMessage: (e) => e.message },
    },
  );
  h.read();
  nodes(h.read())
    .find((n) => n.type === "TextInput" && n.props.accessibilityLabel === "E-mail")
    .props.onChangeText("ana@englishtech.com");
  nodes(h.read())
    .find((n) => n.type === "TextInput" && n.props.accessibilityLabel === "Senha")
    .props.onChangeText("123456");
  const press = button(h.read(), "Entrar").props.onPress;
  press();
  press();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ["ana@englishtech.com", "123456"]);
  finish(new Error("Senha inválida"));
  await flush();
  assert.match(textOf(h.read()), /Senha inválida/);
});

test("detalhes registram ausência somente uma vez e aguardam a API", async () => {
  let finish;
  let calls = 0;
  const lesson = {
    id: "l",
    status: "scheduled",
    teacherName: "Daniel",
    dateLabel: "12 nov",
    time: "18:00 às 19:00",
    title: "Aula",
    startsAt: "2099-11-12T21:00:00Z",
  };
  const h = mountUI(
    path.resolve(__dirname, "../src/screens/LessonDetailsScreen.tsx"),
    { navigation: { goBack() {} }, route: { params: { lesson } } },
    {
      "../contexts/LessonsContext": {
        useLessons: () => ({
          lessons: [lesson],
          canReportAbsence: true,
          reportAbsence: () => {
            calls++;

            return new Promise((resolve) => {
              finish = resolve;
            });
          },
        }),
      },
      "../components/AppHeader": { AppHeader: "AppHeader" },
    },
  );
  h.read();
  h.run();
  const press = button(h.read(), "Não poderei comparecer").props.onPress;
  press();
  press();
  assert.equal(calls, 1);
  finish({ success: false, message: "Sem conexão" });
  await flush();
  assert.match(textOf(h.read()), /Sem conexão/);
  h.close();
});

test("aula já iniciada não oferece registro de ausência ao aluno", () => {
  let calls = 0;
  const lesson = {
    id: "past",
    status: "scheduled",
    teacherName: "Daniel",
    dateLabel: "Passada",
    time: "18:00 às 19:00",
    title: "Aula",
    startsAt: "2000-01-01T21:00:00Z",
  };
  const h = mountUI(
    path.resolve(__dirname, "../src/screens/LessonDetailsScreen.tsx"),
    { navigation: { goBack() {} }, route: { params: { lesson } } },
    {
      "../contexts/LessonsContext": {
        useLessons: () => ({
          lessons: [lesson],
          canReportAbsence: true,
          reportAbsence: async () => {
            calls++;

            return { success: true };
          },
        }),
      },
      "../components/AppHeader": { AppHeader: "AppHeader" },
    },
  );
  assert.equal(button(h.read(), "Não poderei comparecer"), undefined);
  assert.match(textOf(h.read()), /já começou/);
  assert.equal(calls, 0);
  h.close();
});
