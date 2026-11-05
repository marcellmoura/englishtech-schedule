const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { createLoader } = require("./helpers/loadTypeScript.cjs");
const { mountUI, nodes, button, textOf } = require("./helpers/uiHarness.cjs");
const load = createLoader();
const { personalAgenda } = load(path.resolve(__dirname, "../src/utils/personalAgenda.ts"));
const { formatCount } = load(path.resolve(__dirname, "../src/utils/formatCount.ts"));

const lesson = (id, startsAt, status = "scheduled") => ({
  id,
  startsAt,
  status,
  studentId: "s",
  studentName: "Aluno",
  teacherId: "t",
  teacherName: "Professor",
  dateLabel: id,
  time: "18:00 às 19:00",
  title: "Aula",
});

const lessons = [
  lesson("other", "2099-11-12T21:00:00Z"),
  lesson("past-old", "2000-01-01T21:00:00Z", "completed"),
  lesson("next", "2099-11-05T21:00:00Z"),
  lesson("past-recent", "2001-01-01T21:00:00Z"),
];

test("separação pessoal mantém todas as aulas, ordena futuro/histórico e não duplica destaque", () => {
  const original = JSON.stringify(lessons);
  const result = personalAgenda(lessons, Date.parse("2026-11-05T12:00:00Z"));
  assert.equal(result.nextLesson.id, "next");
  assert.deepEqual(
    Array.from(result.upcoming, (l) => l.id),
    ["other"],
  );
  assert.deepEqual(
    Array.from(result.previous, (l) => l.id),
    ["past-recent", "past-old"],
  );
  assert.equal(
    new Set([result.nextLesson, ...result.upcoming, ...result.previous].map((l) => l.id)).size,
    lessons.length,
  );
  assert.equal(JSON.stringify(lessons), original);
  const boundary = personalAgenda(
    [lesson("started", "2026-11-05T12:00:00Z")],
    Date.parse("2026-11-05T12:00:00Z"),
  );
  assert.equal(boundary.nextLesson, undefined);
  assert.equal(boundary.previous.length, 1);
});

test("contagens usam singular somente para uma unidade", () => {
  assert.equal(formatCount(0, "aula", "aulas"), "0 aulas");
  assert.equal(
    formatCount(1, "aula contabilizada", "aulas contabilizadas"),
    "1 aula contabilizada",
  );
  assert.equal(
    formatCount(2, "reposição pendente", "reposições pendentes"),
    "2 reposições pendentes",
  );
});

for (const audience of ["student", "teacher"]) {
  test(`agenda ${audience} alterna listas sem perder seleção, destaque ou total geral`, async () => {
    let reloads = 0;
    const navigated = [];
    const h = mountUI(
      path.resolve(
        __dirname,
        `../src/screens/${audience === "student" ? "Student" : "Teacher"}AgendaScreen.tsx`,
      ),
      {
        route: { params: { userName: "Teste" } },
        navigation: { navigate: (...args) => navigated.push(args) },
      },
      {
        "../contexts/LessonsContext": {
          useLessons: () => ({
            lessons,
            isLoading: false,
            errorMessage: "",
            reloadLessons: async () => {
              reloads++;
            },
            canRegisterResults: true,
            canCancelLessons: true,
          }),
        },
        "../components/AppHeader": { AppHeader: "AppHeader" },
        "../components/AgendaState": { AgendaState: "AgendaState" },
      },
    );
    const tree = () => h.read();
    const list = () => nodes(tree()).find((n) => n.type === "FlatList").props;
    assert.deepEqual(
      Array.from(list().data, (l) => l.id),
      ["other"],
    );
    assert.match(textOf(list().ListHeaderComponent), /Total geral/);
    const highlighted = nodes(list().ListHeaderComponent).filter(
      (n) => n.type?.name === "LessonListItem" && n.props.highlighted,
    );
    assert.equal(highlighted.length, 1);
    assert.equal(highlighted[0].props.lesson.id, "next");
    button(tree(), "Anteriores").props.onPress();
    assert.deepEqual(
      Array.from(list().data, (l) => l.id),
      ["past-recent", "past-old"],
    );
    assert.equal(button(tree(), "Anteriores").props.accessibilityState.selected, true);
    await list().onRefresh();
    assert.equal(reloads, 1);
    assert.equal(button(tree(), "Anteriores").props.accessibilityState.selected, true);
    button(tree(), "Resumo mensal").props.onPress();
    assert.equal(navigated[0][0], "MonthlySummary");
    button(tree(), "Próximas").props.onPress();
    assert.equal(list().data[0].id, "other");
    h.close();
  });
}
