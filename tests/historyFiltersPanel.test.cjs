const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { mountUI, nodes, button, textOf } = require("./helpers/uiHarness.cjs");

test("painel mantém rascunho, recusa período invertido e limpa filtros ao confirmar", () => {
  const calls = [];
  const h = mountUI(
    path.resolve(__dirname, "../src/components/HistoryFiltersPanel.tsx"),
    {
      lessons: [],
      filters: { studentId: "", teacherId: "", type: "", fromDate: "", toDate: "" },
      onChange: (f) => calls.push(f),
    },
    {
      "./AppSheet": { AppSheet: "AppSheet" },
      "./DateSelectionSheet": { DateSelectionSheet: "DateSelectionSheet" },
    },
  );
  button(h.read(), "Filtros").props.onPress();
  button(h.read(), "De: Sem limite").props.onPress();
  nodes(h.read())
    .find((n) => n.type === "DateSelectionSheet")
    .props.onApply(new Date(2026, 10, 6, 12));
  button(h.read(), "Até: Sem limite").props.onPress();
  nodes(h.read())
    .find((n) => n.type === "DateSelectionSheet")
    .props.onApply(new Date(2026, 10, 5, 12));
  button(h.read(), "Aplicar filtros").props.onPress();
  assert.equal(calls.length, 0);
  assert.match(textOf(h.read()), /inicial/);
  button(h.read(), "Limpar").props.onPress();
  button(h.read(), "Aplicar filtros").props.onPress();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].fromDate, "");
});
