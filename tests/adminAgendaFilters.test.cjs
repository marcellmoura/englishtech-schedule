const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { createLoader } = require("./helpers/loadTypeScript.cjs");

process.env.TZ = "America/Fortaleza";

const load = createLoader({});

const { initialAdminFilters, filterAdminLessons, participantOptions, localDateKey } = load(
  path.resolve(__dirname, "../src/utils/adminAgendaFilters.ts"),
);

const { getCountedLessonCount, getReplacementPendingCount } = load(
  path.resolve(__dirname, "../src/utils/lessonCalculations.ts"),
);

const today = new Date("2026-11-05T14:00:00Z");

const lessons = [
  {
    id: "a",
    startsAt: "2026-11-05T21:00:00Z",
    studentId: "s1",
    studentName: "Marcell",
    teacherId: "t1",
    teacherName: "Daniel",
    status: "scheduled",
  },
  {
    id: "b",
    startsAt: "2026-11-05T13:00:00Z",
    studentId: "s2",
    studentName: "Bia",
    teacherId: "t1",
    teacherName: "Daniel",
    status: "completed",
  },
  {
    id: "c",
    startsAt: "2026-11-06T02:59:59Z",
    studentId: "s1",
    studentName: "Marcell",
    teacherId: "t2",
    teacherName: "Ana",
    status: "absence-reported",
    absenceType: "replacement",
  },
  {
    id: "d",
    startsAt: "2026-11-06T03:00:00Z",
    studentId: "s3",
    studentName: "Marcell",
    teacherId: "t2",
    teacherName: "Ana",
    status: "cancelled-by-teacher",
  },
  {
    id: "e",
    startsAt: "2026-11-04T21:00:00Z",
    studentId: "s1",
    studentName: "Marcell",
    teacherId: "t1",
    teacherName: "Daniel",
    status: "student-absent",
  },
];

const ids = (rows) => Array.from(rows, (row) => row.id);

test("agenda inicia em hoje e usa data local, incluindo horários perto da meia-noite", () => {
  const filters = initialAdminFilters(today);
  assert.equal(filters.dateMode, "today");
  assert.equal(filters.date, "2026-11-05");
  assert.deepEqual(ids(filterAdminLessons(lessons, filters, today)), ["b", "a", "c"]);
  assert.equal(localDateKey(new Date("2026-11-06T02:59:59Z")), "2026-11-05");
});

test("data específica e todas as datas recuperam aulas futuras/passadas sem alterar origem", () => {
  const before = JSON.stringify(lessons);
  const filters = { ...initialAdminFilters(today), dateMode: "date", date: "2026-11-04" };
  assert.deepEqual(ids(filterAdminLessons(lessons, filters, today)), ["e"]);
  assert.deepEqual(ids(filterAdminLessons(lessons, { ...filters, dateMode: "all" }, today)), [
    "e",
    "b",
    "a",
    "c",
    "d",
  ]);
  assert.equal(JSON.stringify(lessons), before);
});

test("aluno/professor/status combinam por IDs, inclusive nomes iguais", () => {
  const all = { ...initialAdminFilters(today), dateMode: "all", studentId: "s1" };
  assert.deepEqual(ids(filterAdminLessons(lessons, all, today)), ["e", "a", "c"]);
  assert.deepEqual(
    ids(
      filterAdminLessons(lessons, { ...all, teacherId: "t2", status: "absence-reported" }, today),
    ),
    ["c"],
  );
  assert.deepEqual(
    ids(filterAdminLessons(lessons, { ...all, teacherId: "t2", status: "scheduled" }, today)),
    [],
  );
});

test("resumo acompanha a seleção e não conta a reposição apenas agendada", () => {
  const visible = filterAdminLessons(lessons, initialAdminFilters(today), today);
  assert.equal(getCountedLessonCount(visible), 1);
  assert.equal(getReplacementPendingCount(visible), 1);
  const completed = filterAdminLessons(
    lessons,
    { ...initialAdminFilters(today), status: "scheduled" },
    today,
  );
  assert.equal(getCountedLessonCount(completed), 0);
  assert.equal(getReplacementPendingCount(completed), 0);
});

test("opções deduplicam por ID e incluem todas as pessoas da agenda, independente do recorte", () => {
  const students = participantOptions(lessons, "student");
  assert.equal(students.length, 4);
  assert.equal(students[0].id, "");
  assert.equal(students.filter((p) => p.label === "Marcell").length, 2);
  const teachers = participantOptions(lessons, "teacher");
  assert.deepEqual(ids(teachers), ["", "t2", "t1"]);
});

test("hoje acompanha mudança de dia e limpeza volta aos padrões sem filtros antigos", () => {
  assert.deepEqual(
    ids(filterAdminLessons(lessons, initialAdminFilters(today), new Date("2026-11-06T12:00:00Z"))),
    ["d"],
  );
  const empty = filterAdminLessons([], initialAdminFilters(today), today);
  assert.equal(empty.length, 0);
  assert.equal(initialAdminFilters(today).studentId, "");
  assert.equal(initialAdminFilters(today).status, "");
});

test("período inclui dias inteiros no fuso local, inclusive fronteiras em UTC no dia seguinte", () => {
  const rows = [
    { ...lessons[0], id: "before", startsAt: "2026-11-01T02:59:59.999Z" },
    { ...lessons[0], id: "start", startsAt: "2026-11-01T03:00:00.000Z" },
    { ...lessons[0], id: "end", startsAt: "2026-11-03T02:59:59.999Z" },
    { ...lessons[0], id: "after", startsAt: "2026-11-03T03:00:00.000Z" },
  ];
  const filters = {
    ...initialAdminFilters(today),
    dateMode: "range",
    fromDate: "2026-11-01",
    toDate: "2026-11-02",
  };
  assert.deepEqual(ids(filterAdminLessons(rows, filters)), ["start", "end"]);
  assert.deepEqual(ids(filterAdminLessons(rows, { ...filters, fromDate: "2026-11-02" })), ["end"]);
});

test("período cruza mês e ano sem incluir aula fora dos limites", () => {
  const rows = [
    { ...lessons[0], id: "dec", startsAt: "2026-12-31T21:00:00Z" },
    { ...lessons[0], id: "jan", startsAt: "2027-01-02T02:00:00Z" },
    { ...lessons[0], id: "outside", startsAt: "2027-01-02T03:00:00Z" },
  ];
  assert.deepEqual(
    ids(
      filterAdminLessons(rows, {
        ...initialAdminFilters(today),
        dateMode: "range",
        fromDate: "2026-12-31",
        toDate: "2027-01-01",
      }),
    ),
    ["dec", "jan"],
  );
});

test("período combina participantes/status, atualiza resumo e não modifica a origem", () => {
  const filters = {
    ...initialAdminFilters(today),
    dateMode: "range",
    fromDate: "2026-11-04",
    toDate: "2026-11-06",
    studentId: "s1",
    teacherId: "t1",
  };
  const original = JSON.stringify(lessons);
  const selected = filterAdminLessons(lessons, filters);
  assert.deepEqual(ids(selected), ["e", "a"]);
  assert.equal(getCountedLessonCount(selected), 1);
  assert.deepEqual(ids(filterAdminLessons(lessons, { ...filters, status: "scheduled" })), ["a"]);
  assert.equal(filterAdminLessons(lessons, { ...filters, studentId: "unknown" }).length, 0);
  assert.equal(JSON.stringify(lessons), original);
});

test("datas inválidas, período incompleto ou invertido são recusados sem ampliar a consulta", () => {
  const { agendaRangeError, validAgendaDate } = load(
    path.resolve(__dirname, "../src/utils/adminAgendaFilters.ts"),
  );
  for (const [fromDate, toDate] of [
    ["", "2026-11-06"],
    ["2026-11-06", ""],
    ["2026-11-07", "2026-11-06"],
    ["2026-02-29", "2026-03-01"],
  ]) {
    assert.ok(agendaRangeError(fromDate, toDate));
    assert.equal(
      filterAdminLessons(lessons, {
        ...initialAdminFilters(today),
        dateMode: "range",
        fromDate,
        toDate,
      }).length,
      0,
    );
  }
  assert.equal(validAgendaDate("2024-02-29"), true);
  assert.equal(agendaRangeError("2026-11-05", "2026-11-05"), "");
});
