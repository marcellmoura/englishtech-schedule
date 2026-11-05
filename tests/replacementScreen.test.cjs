const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const { createLoader } = require("./helpers/loadTypeScript.cjs");

function harness() {
  const original = {
    id: "original",
    studentName: "Marcell",
    teacherName: "Daniel",
    status: "absence-reported",
    absenceType: "replacement",
    dateLabel: "13/11/2026",
    time: "10:00 às 11:00",
  };
  const state = { lessons: [original], calls: [], back: 0 };
  const submitting = { current: false };
  const context = {
    get lessons() {
      return state.lessons;
    },
    scheduleReplacement: async (id, input) => {
      state.calls.push({ id, input });
      state.lessons = [{ ...original, replacementLessonId: "new" }];

      return { success: true };
    },
  };
  const module = { exports: {} };
  const file = path.resolve(__dirname, "../src/screens/ScheduleReplacementScreen.tsx");
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, {
    exports: module.exports,
    require(name) {
      if (name === "react-native-safe-area-context") {
        return { SafeAreaView: "SafeAreaView" };
      }
      if (name === "../theme/tokens") {
        return { layout: {}, typography: {} };
      }

      if (name === "react") {
        return { useRef: () => submitting };
      }
      if (name === "../contexts/LessonsContext") {
        return { useLessons: () => context };
      }
      if (name === "../components/AppHeader") {
        return { AppHeader: "AppHeader" };
      }
      if (name === "../components/LessonForm") {
        return { LessonForm: "LessonForm" };
      }
      if (name === "../theme/colors") {
        return { colors: {} };
      }
      if (name === "react-native") {
        return Object.fromEntries(["Pressable", "SafeAreaView", "Text", "View"].map((x) => [x, x]));
      }
      if (name === "../utils/lessonCalculations") {
        return createLoader()(path.resolve(__dirname, "../src/utils/lessonCalculations.ts"));
      }

      return require(name);
    },
  });

  return {
    state,
    render: () =>
      module.exports.ScheduleReplacementScreen({
        navigation: {
          goBack: () => {
            state.back++;
          },
        },
        route: { params: { lessonId: "original" } },
      }),
  };
}

test("formulário vincula participantes e ID original, mantendo-se montado até navegar após sucesso", async () => {
  const h = harness();
  const form = h.render();
  assert.equal(form.type, "LessonForm");
  assert.equal(form.props.studentName, "Marcell");
  assert.equal(form.props.teacherName, "Daniel");
  assert.match(form.props.description, /13\/11\/2026/);
  const result = await form.props.onSubmit({ date: "01/12/2099", time: "18:00" });
  assert.equal(result.success, true);
  assert.equal(h.state.calls[0].id, "original");
  assert.equal(h.render().type, "LessonForm");
  form.props.onBack();
  assert.equal(h.state.back, 1);
});

test("tela recusa pendência inexistente, já agendada e ausência contabilizada", () => {
  for (const lessons of [
    [],
    [{ id: "original", status: "cancelled-by-teacher", replacementLessonId: "new" }],
    [{ id: "original", status: "absence-reported", absenceType: "counted" }],
  ]) {
    const h = harness();
    h.state.lessons = lessons;
    assert.notEqual(h.render().type, "LessonForm");
    assert.equal(h.state.calls.length, 0);
  }
});
