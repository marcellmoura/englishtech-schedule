const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { mountUI, nodes, button } = require("./helpers/uiHarness.cjs");
const initial = { dateMode: "today", date: "2026-11-05", studentId: "", teacherId: "", status: "" };

const lessons = [
  { id: "s1lesson", studentId: "s1", studentName: "João", teacherId: "t1", teacherName: "Daniel" },
];

const mockSheet = { AppSheet: "AppSheet" };

test("painel aplica filtros só ao confirmar e fechar descarta rascunho", () => {
  const calls = [];
  const h = mountUI(
    path.resolve(__dirname, "../src/components/AdminAgendaFilters.tsx"),
    { lessons, filters: initial, onChange: (f) => calls.push(f) },
    {
      "./AppSheet": mockSheet,
      "./DateSelectionSheet": { DateSelectionSheet: "DateSelectionSheet" },
      "./FilterSelect": { FilterChoices: "FilterChoices" },
    },
  );
  button(h.read(), "Filtros").props.onPress();
  button(h.read(), "Todos os alunos ▾").props.onPress();
  nodes(h.read())
    .find((n) => n.type === "FilterChoices")
    .props.onChange("s1");
  assert.equal(calls.length, 0);
  nodes(h.read())
    .find((n) => n.type === "AppSheet")
    .props.onClose();
  assert.equal(calls.length, 0);
  button(h.read(), "Filtros").props.onPress();
  button(h.read(), "Todos os alunos ▾").props.onPress();
  nodes(h.read())
    .find((n) => n.type === "FilterChoices")
    .props.onChange("s1");
  button(h.read(), "Aplicar filtros").props.onPress();
  assert.equal(calls[0].studentId, "s1");
  assert.equal(calls[0].dateMode, "today");
});

test("calendário confirma data local, cancelar preserva seleção e todas as datas é explícito", () => {
  const calls = [];
  const h = mountUI(
    path.resolve(__dirname, "../src/components/DateSelectionSheet.tsx"),
    {
      visible: true,
      value: new Date(2026, 10, 5, 12),
      onClose: () => calls.push("close"),
      onApply: (d) => calls.push(d),
      onAll: () => calls.push("all"),
    },
    { "./AppSheet": mockSheet },
  );
  h.read();
  h.run();
  const day = nodes(h.read()).find(
    (n) => n.type === "Pressable" && n.props.accessibilityLabel === "12 de novembro de 2026",
  );
  day.props.onPress();
  assert.equal(calls.length, 0);
  nodes(h.read())
    .find((n) => n.type === "AppSheet")
    .props.onClose();
  assert.equal(calls[0], "close");
  button(h.read(), "Aplicar data").props.onPress();
  assert.equal(calls[1].getDate(), 12);
  button(h.read(), "Todas as datas").props.onPress();
  assert.equal(calls[2], "all");
});

test("busca por nome sem acentos seleciona o ID, não o rótulo", () => {
  const calls = [];
  const tmpFile = path.resolve(__dirname, "../src/components/FilterSelect.tsx");
  const choices = mountUI(
    tmpFile,
    {
      label: "Aluno",
      options: [
        { id: "", label: "Todos os alunos" },
        { id: "s1", label: "João" },
        { id: "s2", label: "Bia" },
      ],
      value: "",
      onChange: (id) => calls.push(id),
    },
    { __component: "FilterChoices" },
  );
  nodes(choices.read())
    .find((n) => n.type === "TextInput")
    .props.onChangeText("joao");
  const options = nodes(choices.read()).filter((n) => n.type === "Pressable");
  assert.equal(options.length, 2);
  options[1].props.onPress();
  assert.equal(calls[0], "s1");
});

test("intervalo usa calendários no mesmo painel e só aplica período completo e válido", () => {
  const { textOf } = require("./helpers/uiHarness.cjs");
  const calls = [];
  const h = mountUI(
    path.resolve(__dirname, "../src/components/AdminAgendaFilters.tsx"),
    { lessons, filters: { ...initial, fromDate: "", toDate: "" }, onChange: (f) => calls.push(f) },
    {
      "./AppSheet": mockSheet,
      "./DateSelectionSheet": { DateSelectionSheet: "DateSelectionSheet" },
      "./FilterSelect": { FilterChoices: "FilterChoices" },
    },
  );
  const tree = () => h.read();
  const sheet = () => nodes(tree()).find((n) => n.type === "AppSheet");
  const pick = (prefix, day) => {
    nodes(sheet())
      .find((n) => n.type === "Pressable" && textOf(n).startsWith(prefix))
      .props.onPress();
    const calendar = nodes(sheet()).find((n) => n.type === "DateSelectionSheet");
    assert.equal(calendar.props.embedded, true);
    calendar.props.onApply(new Date(2026, 10, day, 12));
  };
  button(tree(), "Filtros").props.onPress();
  button(sheet(), "Período").props.onPress();
  button(sheet(), "Aplicar filtros").props.onPress();
  assert.equal(calls.length, 0);
  assert.match(textOf(sheet()), /datas inicial e final/);
  pick("De:", 12);
  pick("Até:", 5);
  button(sheet(), "Aplicar filtros").props.onPress();
  assert.equal(calls.length, 0);
  assert.match(textOf(sheet()), /anterior ou igual/);
  pick("Até:", 13);
  assert.equal(calls.length, 0);
  sheet().props.onClose();
  assert.equal(calls.length, 0);
  button(tree(), "Filtros").props.onPress();
  button(sheet(), "Período").props.onPress();
  assert.ok(button(sheet(), "De: Selecionar"));
  pick("De:", 5);
  pick("Até:", 12);
  button(sheet(), "Todos os alunos ▾").props.onPress();
  nodes(sheet())
    .find((n) => n.type === "FilterChoices")
    .props.onChange("s1");
  button(sheet(), "Aplicar filtros").props.onPress();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].dateMode, "range");
  assert.equal(calls[0].fromDate, "2026-11-05");
  assert.equal(calls[0].toDate, "2026-11-12");
  assert.equal(calls[0].studentId, "s1");
  h.close();
});

test("período sinaliza seleção e permite hoje/remover/limpar sem datas ocultas", () => {
  const { textOf } = require("./helpers/uiHarness.cjs");
  const calls = [];
  const applied = {
    ...initial,
    dateMode: "range",
    fromDate: "2026-11-05",
    toDate: "2026-11-12",
    studentId: "s1",
  };
  const h = mountUI(
    path.resolve(__dirname, "../src/components/AdminAgendaFilters.tsx"),
    { lessons, filters: applied, onChange: (f) => calls.push(f) },
    {
      "./AppSheet": mockSheet,
      "./DateSelectionSheet": { DateSelectionSheet: "DateSelectionSheet" },
    },
  );
  assert.ok(button(h.read(), "Filtros (2)"));
  assert.ok(button(h.read(), "Alterar período"));
  assert.equal(button(h.read(), "Próximo dia"), undefined);
  assert.match(textOf(h.read()), /05\/11\/2026 até 12\/11\/2026/);
  button(h.read(), "Remover período e voltar para hoje").props.onPress();
  assert.equal(calls[0].dateMode, "today");
  assert.equal(calls[0].fromDate, "");
  assert.equal(calls[0].studentId, "s1");
  button(h.read(), "Hoje").props.onPress();
  assert.equal(calls[1].toDate, "");
  button(h.read(), "Filtros (2)").props.onPress();
  const sheet = () => nodes(h.read()).find((n) => n.type === "AppSheet");
  button(sheet(), "Limpar").props.onPress();
  assert.equal(calls.length, 2);
  button(sheet(), "Aplicar filtros").props.onPress();
  assert.equal(calls[2].dateMode, "today");
  assert.equal(calls[2].studentId, "");
  assert.equal(calls[2].fromDate, "");
  h.close();
});
