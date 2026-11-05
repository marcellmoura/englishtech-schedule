const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { createLoader } = require("./helpers/loadTypeScript.cjs");

process.env.TZ = "America/Fortaleza";

const { monthlySummary, initialMonthlyFilters, monthlyPeriodLabel, shiftMonthlyPeriod } =
  createLoader()(path.resolve(__dirname, "../src/utils/monthlySummary.ts"));

const filter = { year: 2026, month: 11, studentId: "", teacherId: "" };

const lesson = (id, status, extra = {}) => ({
  id,
  status,
  startsAt: "2026-11-05T21:00:00Z",
  studentId: "s",
  teacherId: "t",
  ...extra,
});

test("categorias mensais são separadas e apenas três compõem a contabilização", () => {
  const result = monthlySummary(
    [
      lesson("completed", "completed"),
      lesson("absent", "student-absent"),
      lesson("late", "absence-reported", { absenceType: "counted" }),
      lesson("early", "absence-reported", { absenceType: "replacement" }),
      lesson("cancelled", "cancelled-by-teacher"),
      lesson("scheduled", "scheduled"),
    ],
    filter,
  );
  assert.equal(result.counted, 3);
  assert.equal(result.lessons.length, 6);
  for (const key of [
    "completed",
    "studentAbsent",
    "lateAbsence",
    "scheduled",
    "eligibleAbsence",
    "teacherCancelled",
  ]) {
    assert.equal(result[key], 1);
  }
  assert.equal(result.pendingReplacements, 2);
});

test("fronteiras usam mês/ano local, não o mês UTC, incluindo mudança do ano", () => {
  const rows = [
    lesson("oct", "completed", { startsAt: "2026-11-01T02:59:59Z" }),
    lesson("novStart", "completed", { startsAt: "2026-11-01T03:00:00Z" }),
    lesson("novEnd", "completed", { startsAt: "2026-12-01T02:59:59Z" }),
    lesson("dec", "completed", { startsAt: "2026-12-01T03:00:00Z" }),
    lesson("year", "completed", { startsAt: "2027-01-01T02:00:00Z" }),
  ];
  assert.deepEqual(
    Array.from(monthlySummary(rows, filter).lessons, (l) => l.id),
    ["novStart", "novEnd"],
  );
  assert.equal(monthlySummary(rows, { ...filter, month: 12 }).counted, 2);
  assert.equal(monthlySummary(rows, { ...filter, year: 2027, month: 1 }).counted, 0);
});

test("filtros combinam IDs e não alteram dados, mesmo com nomes iguais", () => {
  const rows = [
    lesson("a", "completed"),
    lesson("b", "student-absent", { studentId: "s2" }),
    lesson("c", "completed", { teacherId: "t2" }),
  ];
  const original = JSON.stringify(rows);
  assert.equal(monthlySummary(rows, { ...filter, studentId: "s" }).counted, 2);
  assert.equal(monthlySummary(rows, { ...filter, teacherId: "t" }).counted, 2);
  assert.equal(monthlySummary(rows, { ...filter, studentId: "s", teacherId: "t" }).counted, 1);
  assert.equal(monthlySummary(rows, { ...filter, studentId: "missing" }).counted, 0);
  assert.equal(JSON.stringify(rows), original);
});

test("reposição concluída conta no próprio mês e não reconta origem resolvida", () => {
  const rows = [
    lesson("origin", "cancelled-by-teacher", {
      startsAt: "2026-10-25T21:00:00Z",
      replacementLessonId: "new",
    }),
    lesson("new", "completed", { replacesLessonId: "origin" }),
  ];
  assert.equal(monthlySummary(rows, { ...filter, month: 10 }).counted, 0);
  assert.equal(monthlySummary(rows, { ...filter, month: 10 }).pendingReplacements, 0);
  assert.equal(monthlySummary(rows, filter).counted, 1);
  rows[1].status = "scheduled";
  assert.equal(monthlySummary(rows, filter).counted, 0);
});

test("período sem aulas tem zeros; períodos inválidos são recusados", () => {
  const result = monthlySummary([], filter);
  assert.equal(result.counted, 0);
  assert.equal(result.lessons.length, 0);
  for (const invalid of [
    { month: 0 },
    { month: 13 },
    { year: 0 },
    { year: 10000 },
    { year: 2026.5 },
  ]) {
    assert.throws(() => monthlySummary([], { ...filter, ...invalid }), /mês e ano/);
  }
});

test("navegação mensal cruza ano, preserva pessoas e respeita limites", () => {
  const december = { ...filter, month: 12, studentId: "s" };
  const january = shiftMonthlyPeriod(december, 1);
  assert.equal(january.year, 2027);
  assert.equal(january.month, 1);
  assert.equal(january.studentId, "s");
  assert.equal(shiftMonthlyPeriod(january, -1).year, 2026);
  assert.equal(shiftMonthlyPeriod({ ...filter, year: 1900, month: 1 }, -1).year, 1900);
  assert.equal(shiftMonthlyPeriod({ ...filter, year: 9999, month: 12 }, 1).year, 9999);
  assert.equal(initialMonthlyFilters(new Date("2027-01-01T02:00:00Z")).year, 2026);
  assert.match(monthlyPeriodLabel(filter), /novembro.*2026/);
});
