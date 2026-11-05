const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { mountUI, nodes, button, textOf } = require("./helpers/uiHarness.cjs");
const value = { month: 11, year: 2026, studentId: "", teacherId: "" };

const rows = [
  {
    id: "l",
    startsAt: "2026-11-05T21:00:00Z",
    studentId: "s",
    studentName: "Marcell",
    teacherId: "t",
    teacherName: "Daniel",
    status: "completed",
    time: "18:00 às 19:00",
    dateLabel: "05/11",
    title: "Aula",
  },
];

test("painel mensal guarda rascunho, descarta ao fechar, valida ano e combina pessoas antes de aplicar", () => {
  const calls = [];
  const h = mountUI(
    path.resolve(__dirname, "../src/components/MonthlyFiltersPanel.tsx"),
    { lessons: rows, value, administrative: true, onChange: (f) => calls.push(f) },
    {
      "./AppSheet": { AppSheet: "AppSheet" },
      "./FilterSelect": { FilterChoices: "FilterChoices" },
    },
  );
  const tree = () => h.read();
  const open = () =>
    button(tree(), "Selecionar mês, ano e filtros do resumo mensal").props.onPress();
  open();
  button(tree(), "Mês: novembro ▾").props.onPress();
  nodes(tree())
    .find((n) => n.type === "FilterChoices")
    .props.onChange("12");
  nodes(tree())
    .find((n) => n.type === "AppSheet")
    .props.onClose();
  assert.equal(calls.length, 0);
  open();
  assert.ok(button(tree(), "Mês: novembro ▾"));
  const yearField = () =>
    nodes(tree()).find((n) => n.type === "TextInput" && n.props.accessibilityLabel === "Ano");
  yearField().props.onChangeText("20");
  button(tree(), "Aplicar período").props.onPress();
  assert.equal(calls.length, 0);
  assert.match(textOf(tree()), /1900/);
  yearField().props.onChangeText("2027");
  button(tree(), "Aluno: Todos os alunos ▾").props.onPress();
  nodes(tree())
    .find((n) => n.type === "FilterChoices")
    .props.onChange("s");
  button(tree(), "Professor: Todos os professores ▾").props.onPress();
  nodes(tree())
    .find((n) => n.type === "FilterChoices")
    .props.onChange("t");
  assert.equal(calls.length, 0);
  button(tree(), "Aplicar período").props.onPress();
  assert.equal(calls[0].year, 2027);
  assert.equal(calls[0].studentId, "s");
  assert.equal(calls[0].teacherId, "t");
  h.close();
});

test("limpar pessoas conserva período e painel pessoal não oferece seleção de terceiros", () => {
  const calls = [];
  const h = mountUI(
    path.resolve(__dirname, "../src/components/MonthlyFiltersPanel.tsx"),
    {
      lessons: rows,
      value: { ...value, studentId: "s", teacherId: "t" },
      administrative: true,
      onChange: (f) => calls.push(f),
    },
    { "./AppSheet": { AppSheet: "AppSheet" } },
  );
  button(h.read(), "Selecionar mês, ano e filtros do resumo mensal").props.onPress();
  button(h.read(), "Limpar pessoas").props.onPress();
  button(h.read(), "Aplicar período").props.onPress();
  assert.equal(calls[0].month, 11);
  assert.equal(calls[0].studentId, "");
  h.props({ lessons: rows, value, administrative: false, onChange() {} });
  button(h.read(), "Selecionar mês, ano e filtros do resumo mensal").props.onPress();
  assert.equal(button(h.read(), "Limpar pessoas"), undefined);
  h.close();
});

for (const role of ["student", "teacher", "admin"]) {
  test(`resumo ${role} usa recorte autorizado e preserva mês durante atualização`, () => {
    let loading = false;
    let errorMessage = "";
    let reload = 0;
    const h = mountUI(
      path.resolve(__dirname, "../src/screens/MonthlySummaryScreen.tsx"),
      { navigation: { goBack() {} } },
      {
        "../contexts/AuthContext": {
          useAuth: () => ({ session: { user: { role, id: role === "student" ? "s" : "t" } } }),
        },
        "../contexts/LessonsContext": {
          useLessons: () => ({
            lessons: [
              ...rows,
              { ...rows[0], id: "other", studentId: "otherS", teacherId: "otherT" },
            ],
            isLoading: loading,
            errorMessage,
            reloadLessons: async () => {
              reload++;
            },
          }),
        },
        "../components/AppHeader": { AppHeader: "AppHeader" },
        "../components/MonthlyFiltersPanel": { MonthlyFiltersPanel: "MonthlyFiltersPanel" },
      },
    );
    const tree = () => h.read();
    const panel = () => nodes(tree()).find((n) => n.type === "MonthlyFiltersPanel");
    const list = () => nodes(tree()).find((n) => n.type === "FlatList").props;
    panel().props.onChange(value);
    assert.equal(list().data.length, role === "admin" ? 2 : 1);
    list().onRefresh();
    assert.equal(reload, 1);
    assert.equal(panel().props.value.month, 11);
    loading = true;
    assert.equal(list().data.length, 0);
    loading = false;
    errorMessage = "Sem rede";
    assert.equal(list().data.length, 0);
    assert.match(textOf(tree()), /Sem rede/);
    errorMessage = "";
    button(tree(), "Próximo mês").props.onPress();
    assert.equal(list().data.length, 0);
    assert.match(textOf(tree()), /Nenhuma aula/);
    h.close();
  });
}

test("resumo mensal destaca o total e permite consultar/ocultar explicação sem alterar o período", () => {
  const h = mountUI(
    path.resolve(__dirname, "../src/screens/MonthlySummaryScreen.tsx"),
    { navigation: { goBack() {} } },
    {
      "../contexts/AuthContext": {
        useAuth: () => ({ session: { user: { role: "admin", id: "a" } } }),
      },
      "../contexts/LessonsContext": {
        useLessons: () => ({
          lessons: rows,
          isLoading: false,
          errorMessage: "",
          reloadLessons: async () => {},
        }),
      },
      "../components/AppHeader": { AppHeader: "AppHeader" },
      "../components/MonthlyFiltersPanel": { MonthlyFiltersPanel: "MonthlyFiltersPanel" },
    },
  );
  const panel = () => nodes(h.read()).find((n) => n.type === "MonthlyFiltersPanel");
  panel().props.onChange(value);
  assert.match(textOf(h.read()), /Contabilizadas neste mês/);
  assert.match(textOf(h.read()), /Outras situações/);
  assert.equal(textOf(h.read()).includes("O mês considera"), false);
  button(h.read(), "Como funciona a contagem").props.onPress();
  assert.match(textOf(h.read()), /O mês considera/);
  assert.equal(button(h.read(), "Ocultar explicação").props.accessibilityState.expanded, true);
  button(h.read(), "Ocultar explicação").props.onPress();
  assert.equal(textOf(h.read()).includes("O mês considera"), false);
  assert.equal(panel().props.value.month, 11);
  h.close();
});
