const assert = require("node:assert/strict");
const { once } = require("node:events");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { before, test } = require("node:test");
const axios = require("axios");
const { createLoader } = require("./helpers/loadTypeScript.cjs");

process.env.TZ = "America/Fortaleza";

let createApp;
let openDatabase;
let hashes;

const users = [
  { id: "student", email: "aluno@example.test", role: "student" },
  { id: "teacher", email: "professor@example.test", role: "teacher" },
  { id: "admin", email: "admin@example.test", role: "admin" },
];

before(async () => {
  const importServer = (name) =>
    import(pathToFileURL(path.resolve(__dirname, `../server/src/${name}.ts`)).href);
  ({ createApp } = await importServer("app"));
  ({ openDatabase } = await importServer("database"));
  const { hashPassword } = await importServer("passwords");
  hashes = await Promise.all(users.map(() => hashPassword("123456")));
});

function services(url) {
  const load = createLoader({ EXPO_PUBLIC_API_URL: url });

  return {
    ...load(path.resolve(__dirname, "../src/services/api.ts")),
    ...load(path.resolve(__dirname, "../src/services/authService.ts")),
    ...load(path.resolve(__dirname, "../src/services/lessonService.ts")),
    ...load(path.resolve(__dirname, "../src/services/userService.ts")),
    ...load(path.resolve(__dirname, "../src/services/historyService.ts")),
    ...load(path.resolve(__dirname, "../src/services/notificationService.ts")),
    ...load(path.resolve(__dirname, "../src/utils/monthlySummary.ts")),
  };
}

async function fixture(t) {
  const database = openDatabase(":memory:");
  for (const [index, user] of users.entries()) {
    database
      .prepare("INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)")
      .run(user.id, `Teste ${user.role}`, user.email, hashes[index], user.role);
  }
  const server = createApp(database).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    database.close();
  });

  return { database, ...services(`http://127.0.0.1:${server.address().port}`) };
}

for (const user of users) {
  test(`Axios real autentica ${user.role} e envia token nas chamadas protegidas`, async (t) => {
    const client = await fixture(t);
    const session = await client.login(` ${user.email.toUpperCase()} `, "123456");
    assert.equal(session.user.role, user.role);
    client.setApiToken(session.token);
    const me = await client.api.get("/auth/me");
    assert.equal(me.data.user.id, user.id);
    if (user.role === "admin") {
      const result = await client.api.get("/users");
      assert.equal(result.data.users.length, 3);
    } else {
      await assert.rejects(client.api.get("/users"), (error) => error.response.status === 403);
    }
    client.setApiToken(null);
    await assert.rejects(client.api.get("/auth/me"), (error) => error.response.status === 401);
  });
}

test("senha errada gera mensagem compreensível e não cria sessão", async (t) => {
  const client = await fixture(t);
  await assert.rejects(client.login(users[0].email, "errada"), (error) => {
    assert.equal(client.getApiErrorMessage(error), "E-mail ou senha inválidos.");

    return error.response.status === 401;
  });
  assert.equal(client.database.prepare("SELECT count(*) AS count FROM sessions").get().count, 0);
});

test("serviço de logout revoga o token na API real", async (t) => {
  const client = await fixture(t);
  const session = await client.login(users[0].email, "123456");
  await client.logout(session.token);
  assert.equal(client.database.prepare("SELECT count(*) AS count FROM sessions").get().count, 0);
  client.setApiToken(session.token);
  await assert.rejects(client.api.get("/auth/me"), (error) => error.response.status === 401);
});

test("limite de tentativas da API é traduzido pelo cliente", async (t) => {
  const client = await fixture(t);
  for (let i = 0; i < 10; i++) {
    await assert.rejects(client.login("", ""));
  }
  await assert.rejects(client.login(users[0].email, "123456"), (error) => {
    assert.match(client.getApiErrorMessage(error), /Muitas tentativas/);

    return error.response.status === 429;
  });
});

test("diferencia timeout, rede e falha HTTP sem expor detalhes de senha", () => {
  const client = services("http://127.0.0.1:3000");
  assert.match(
    client.getApiErrorMessage(new axios.AxiosError("timeout", "ECONNABORTED")),
    /demorou/,
  );
  assert.match(
    client.getApiErrorMessage(new axios.AxiosError("Network Error", "ERR_NETWORK")),
    /conectar/,
  );
  const failure = new axios.AxiosError("internal", "ERR_BAD_RESPONSE");
  failure.response = { status: 500 };
  assert.match(client.getApiErrorMessage(failure), /API não conseguiu/);
});

test("endereço ausente impede pedido e explica a configuração necessária", async () => {
  const client = services("");
  await assert.rejects(client.login(users[0].email, "123456"), /EXPO_PUBLIC_API_URL/);
});

test("resposta de login inválida não é aceita como sessão", async () => {
  const client = services("http://127.0.0.1:3000");
  client.api.defaults.adapter = async (config) => ({
    data: { token: "invalido", user: { role: "admin" } },
    status: 200,
    statusText: "OK",
    headers: {},
    config,
  });
  await assert.rejects(client.login(users[0].email, "123456"), /sessão inválida/);
});

test("Axios consulta aulas próprias e formata os horários no fuso do aparelho", async (t) => {
  const client = await fixture(t);
  client.database
    .prepare("INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)")
    .run("other-student", "Outro aluno", "outro@example.test", "hash", "student");
  const insert = client.database.prepare(
    "INSERT INTO lessons (id, student_id, teacher_id, title, starts_at, ends_at) VALUES (?, ?, ?, ?, ?, ?)",
  );
  insert.run(
    "own-lesson",
    "student",
    "teacher",
    "Aula própria",
    "2026-11-06T21:00:00.000Z",
    "2026-11-06T22:00:00.000Z",
  );
  insert.run(
    "other-lesson",
    "other-student",
    "teacher",
    "Aula de outro aluno",
    "2026-11-07T21:00:00.000Z",
    "2026-11-07T22:00:00.000Z",
  );
  const session = await client.login(users[0].email, "123456");
  const lessons = await client.getLessons(session.token);
  assert.equal(lessons.length, 1);
  assert.equal(lessons[0].id, "own-lesson");
  assert.equal(lessons[0].studentId, "student");
  assert.equal(lessons[0].teacherId, "teacher");
  assert.equal(lessons[0].time, "18:00 às 19:00");
  assert.match(lessons[0].dateLabel, /2026/);
});

test("agenda vazia retorna lista vazia sem mocks", async (t) => {
  const client = await fixture(t);
  const session = await client.login(users[0].email, "123456");
  assert.equal((await client.getLessons(session.token)).length, 0);
});

test("contrato inválido de aulas é rejeitado pelo serviço", async () => {
  const client = services("http://127.0.0.1:3000");
  client.api.defaults.adapter = async (config) => ({
    data: { lessons: [{ id: "invalida" }] },
    status: 200,
    statusText: "OK",
    headers: {},
    config,
  });
  await assert.rejects(client.getLessons("token"), /agenda inválida/);
});

test("consulta cancelada não é tratada como resposta de agenda", async () => {
  const client = services("http://127.0.0.1:3000");
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(client.getLessons("token", controller.signal), (error) =>
    axios.isCancel(error),
  );
});

test("Axios cadastra e edita aula real e participante consulta a alteração", async (t) => {
  const client = await fixture(t);
  const admin = await client.login(users[2].email, "123456");
  const participants = await client.getUsers(admin.token);
  assert.equal(participants.length, 3);
  const created = await client.createLesson(admin.token, {
    studentId: "student",
    teacherId: "teacher",
    date: "06/11/2099",
    time: "23:00",
  });
  assert.equal(created.time, "23:00 às 00:00");
  assert.equal(created.startsAt, "2099-11-07T02:00:00.000Z");
  const edited = await client.updateLesson(admin.token, created.id, {
    date: "07/11/2099",
    time: "20:00",
  });
  assert.equal(edited.id, created.id);
  assert.equal(edited.time, "20:00 às 21:00");
  const student = await client.login(users[0].email, "123456");
  const agenda = await client.getLessons(student.token);
  assert.equal(agenda.length, 1);
  assert.equal(agenda[0].startsAt, edited.startsAt);
});

test("conflito de gravação é exibido com a mensagem da API", async (t) => {
  const client = await fixture(t);
  const admin = await client.login(users[2].email, "123456");
  const input = { studentId: "student", teacherId: "teacher", date: "06/11/2099", time: "18:00" };
  await client.createLesson(admin.token, input);
  await assert.rejects(client.createLesson(admin.token, { ...input, time: "18:30" }), (error) => {
    assert.match(client.getLessonWriteErrorMessage(error), /intervalo/);

    return error.response.status === 409;
  });
});

test("data inválida é rejeitada pelo cliente antes de enviar a gravação", async () => {
  const client = services("http://127.0.0.1:3000");
  let requests = 0;
  client.api.defaults.adapter = async () => {
    requests++;
    throw new Error("Não deveria enviar");
  };
  await assert.rejects(
    client.createLesson("token", {
      studentId: "s",
      teacherId: "t",
      date: "31/02/2099",
      time: "18:00",
    }),
    /data e um horário válidos/,
  );
  assert.equal(requests, 0);
});

test("falha de rede ao salvar informa que é preciso conferir a agenda", () => {
  const client = services("http://127.0.0.1:3000");
  const error = new axios.AxiosError("Network Error", "ERR_NETWORK");
  assert.match(client.getLessonWriteErrorMessage(error), /confirmar o salvamento/);
  assert.match(client.getLessonWriteErrorMessage(error), /Atualize a agenda/);
});

test("serviço Axios registra ausência e lê a classificação persistida da API", async (t) => {
  const client = await fixture(t);
  client.database.exec(`INSERT INTO lessons (id, student_id, teacher_id, title, starts_at, ends_at)
    VALUES ('absence', 'student', 'teacher', 'Aula', '2099-11-05T21:00:00.000Z', '2099-11-05T22:00:00.000Z')`);
  const session = await client.login(users[0].email, "123456");
  const saved = await client.reportAbsence(session.token, "absence");
  assert.equal(saved.status, "absence-reported");
  assert.equal(saved.absenceType, "replacement");
  assert.equal((await client.getLessons(session.token))[0].absenceType, "replacement");
  await assert.rejects(
    client.reportAbsence(session.token, "absence"),
    (error) => error.response.status === 409,
  );
  assert.equal(
    client.database.prepare("SELECT count(*) AS count FROM lesson_occurrences").get().count,
    1,
  );
});

test("Axios cancela a aula docente e aluno consulta o status confirmado", async (t) => {
  const client = await fixture(t);
  client.database.exec(`INSERT INTO lessons (id, student_id, teacher_id, title, starts_at, ends_at)
    VALUES ('cancel', 'student', 'teacher', 'Aula', '2099-11-05T21:00:00.000Z', '2099-11-05T22:00:00.000Z')`);
  const teacher = await client.login(users[1].email, "123456");
  const saved = await client.cancelLessonByTeacher(teacher.token, "cancel");
  assert.equal(saved.status, "cancelled-by-teacher");
  assert.equal(saved.absenceType, undefined);
  const student = await client.login(users[0].email, "123456");
  assert.equal((await client.getLessons(student.token))[0].status, "cancelled-by-teacher");
  await assert.rejects(
    client.cancelLessonByTeacher(teacher.token, "cancel"),
    (error) => error.response.status === 409,
  );
});

test("cancelamento docente gera reposição pendente, sem contabilizar a aula", () => {
  const load = createLoader({});
  const { getCountedLessonCount, getReplacementPendingCount } = load(
    path.resolve(__dirname, "../src/utils/lessonCalculations.ts"),
  );
  const lessons = [
    { status: "cancelled-by-teacher" },
    { status: "absence-reported", absenceType: "replacement" },
    { status: "absence-reported", absenceType: "counted" },
    { status: "scheduled" },
  ];
  assert.equal(getCountedLessonCount(lessons), 1);
  assert.equal(getReplacementPendingCount(lessons), 2);
});

for (const status of ["completed", "student-absent"]) {
  test(`Axios registra ${status} e totais passam a contabilizar uma aula`, async (t) => {
    const client = await fixture(t);
    client.database
      .exec(`INSERT INTO lessons (id, student_id, teacher_id, title, starts_at, ends_at)
      VALUES ('result', 'student', 'teacher', 'Aula', '2000-01-01T21:00:00.000Z', '2000-01-01T22:00:00.000Z')`);
    const teacher = await client.login(users[1].email, "123456");
    const saved = await client.registerLessonResult(teacher.token, "result", status);
    assert.equal(saved.status, status);
    const student = await client.login(users[0].email, "123456");
    const lessons = await client.getLessons(student.token);
    assert.equal(lessons[0].status, status);
    const load = createLoader({});
    const { getCountedLessonCount, getReplacementPendingCount } = load(
      path.resolve(__dirname, "../src/utils/lessonCalculations.ts"),
    );
    assert.equal(getCountedLessonCount(lessons), 1);
    assert.equal(getReplacementPendingCount(lessons), 0);
    await assert.rejects(
      client.registerLessonResult(teacher.token, "result", status),
      (error) => error.response.status === 409,
    );
    assert.equal(getCountedLessonCount(await client.getLessons(teacher.token)), 1);
  });
}

test("Axios agenda reposição, baixa pendência e só resultado contabiliza, sem contar a original", async (t) => {
  const client = await fixture(t);
  client.database
    .exec(`INSERT INTO lessons (id, student_id, teacher_id, title, starts_at, ends_at, status)
    VALUES ('original', 'student', 'teacher', 'Aula', '2099-11-05T21:00:00.000Z', '2099-11-05T22:00:00.000Z', 'cancelled-by-teacher')`);
  const session = await client.login(users[2].email, "123456");
  const load = createLoader({});
  const { getCountedLessonCount, getReplacementPendingCount } = load(
    path.resolve(__dirname, "../src/utils/lessonCalculations.ts"),
  );
  assert.equal(getReplacementPendingCount(await client.getLessons(session.token)), 1);
  const [original, replacement] = await client.scheduleReplacement(session.token, "original", {
    date: "01/12/2099",
    time: "18:00",
  });
  assert.equal(original.replacementLessonId, replacement.id);
  assert.equal(replacement.replacesLessonId, "original");
  let lessons = await client.getLessons(session.token);
  assert.equal(getCountedLessonCount(lessons), 0);
  assert.equal(getReplacementPendingCount(lessons), 0);
  const { registerLessonResult } = await import(
    pathToFileURL(path.resolve(__dirname, "../server/src/lessonWrites.ts")).href
  );
  registerLessonResult(client.database, replacement.id, "teacher", { status: "completed" }, () =>
    Date.parse(replacement.endsAt),
  );
  lessons = await client.getLessons(session.token);
  assert.equal(getCountedLessonCount(lessons), 1);
  assert.equal(getReplacementPendingCount(lessons), 0);
  const student = await client.login(users[0].email, "123456");
  assert.equal(
    (await client.getLessons(student.token)).find((l) => l.id === replacement.id).replacesLessonId,
    "original",
  );
});

test("nova ocorrência na reposição abre uma pendência sem reabrir a original", () => {
  const load = createLoader({});
  const { getReplacementPendingCount, getCountedLessonCount } = load(
    path.resolve(__dirname, "../src/utils/lessonCalculations.ts"),
  );
  const lessons = [
    { id: "old", status: "cancelled-by-teacher", replacementLessonId: "new" },
    { id: "new", status: "absence-reported", absenceType: "replacement", replacesLessonId: "old" },
  ];
  assert.equal(getReplacementPendingCount(lessons), 1);
  assert.equal(getCountedLessonCount(lessons), 0);
});

test("Axios consulta histórico administrativo com rótulo e filtro; aluno é recusado", async (t) => {
  const client = await fixture(t);
  client.database
    .exec(`INSERT INTO lessons (id, student_id, teacher_id, title, starts_at, ends_at, status)
    VALUES ('history', 'student', 'teacher', 'Aula', '2000-01-01T21:00:00Z', '2000-01-01T22:00:00Z', 'completed');
    INSERT INTO lesson_occurrences VALUES ('event', 'history', 'teacher', 'lesson-completed', NULL, '2026-11-05T12:00:00Z', '2000-01-01T21:00:00Z');`);
  const admin = await client.login(users[2].email, "123456");
  const page = await client.getHistory(admin.token, "history");
  assert.equal(page.events.length, 1);
  assert.equal(client.historyEventTitle(page.events[0]), "Aula realizada");
  assert.equal(page.events[0].actorName, "Teste teacher");
  const student = await client.login(users[0].email, "123456");
  await assert.rejects(client.getHistory(student.token), (error) => error.response.status === 403);
});

for (const data of [
  { events: [], hasMore: true, nextOffset: 50 },
  { events: [{ id: "invalid" }], hasMore: false, nextOffset: null },
  { events: [], hasMore: false, nextOffset: 50 },
]) {
  test("serviço rejeita contrato de histórico inválido", async () => {
    const client = services("http://example.test");
    client.api.defaults.adapter = async (config) => ({
      data,
      status: 200,
      statusText: "OK",
      headers: {},
      config,
    });
    await assert.rejects(client.getHistory("token"), /histórico inválido/);
  });
}

test("período do histórico converte dias locais e recusa intervalo invertido", () => {
  const client = services("http://example.test");
  const params = client.historyFilterParams({
    fromDate: "2026-11-05",
    toDate: "2026-11-05",
    studentId: "s",
    teacherId: "",
    type: "",
  });
  assert.equal(params.from, "2026-11-05T03:00:00.000Z");
  assert.equal(params.until, "2026-11-06T03:00:00.000Z");
  assert.equal(params.studentId, "s");
  assert.throws(
    () => client.historyFilterParams({ fromDate: "2026-11-06", toDate: "2026-11-05" }),
    /inicial/,
  );
  assert.throws(() => client.historyFilterParams({ fromDate: "2026-02-31" }), /inválida/);
});

test("Axios consulta avisos próprios e confirma leitura persistida", async (t) => {
  const c = await fixture(t);
  c.database.exec(
    `INSERT INTO lessons(id,student_id,teacher_id,title,starts_at,ends_at) VALUES('notice','student','teacher','Aula','2099-11-05T21:00:00Z','2099-11-05T22:00:00Z');`,
  );
  const student = await c.login(users[0].email, "123456");
  await c.reportAbsence(student.token, "notice");
  const teacher = await c.login(users[1].email, "123456");
  const page = await c.getNotifications(teacher.token);
  assert.equal(page.unreadCount, 1);
  await c.markNotificationRead(teacher.token, page.notifications[0].id);
  assert.equal((await c.getNotifications(teacher.token)).unreadCount, 0);
});

test("Axios real gerencia pessoa, preserva perfil e informa e-mail duplicado", async (t) => {
  const client = await fixture(t);
  const admin = await client.login("admin@example.test", "123456");
  const person = await client.createPerson(admin.token, {
    name: "Nova Pessoa",
    email: "nova@englishtech.com",
    role: "student",
    password: "123456",
  });
  assert.equal(person.active, true);
  assert.equal((await client.login(person.email, "123456")).user.id, person.id);
  const changed = await client.updatePerson(admin.token, person.id, {
    name: "Nome atualizado",
    email: person.email,
  });
  assert.equal(changed.name, "Nome atualizado");
  assert.equal(changed.role, "student");
  await assert.rejects(
    client.createPerson(admin.token, {
      name: "Outra",
      email: person.email,
      role: "teacher",
      password: "123456",
    }),
    (e) => client.getPeopleError(e) === "Este e-mail já está cadastrado.",
  );
  assert.equal((await client.setPersonActive(admin.token, person.id, false)).active, false);
  await assert.rejects(client.login(person.email, "123456"), (e) => e.response.status === 401);
  await client.resetPersonPassword(admin.token, person.id, "123456");
  assert.equal((await client.setPersonActive(admin.token, person.id, true)).active, true);
  assert.equal((await client.login(person.email, "123456")).user.id, person.id);
});

test("resumo mensal integra SQLite/Axios nos três perfis e não duplica reposição entre meses", async (t) => {
  const client = await fixture(t);
  for (const [id, role] of [
    ["other-s", "student"],
    ["other-t", "teacher"],
  ]) {
    client.database
      .prepare("INSERT INTO users(id,name,email,role,password_hash) VALUES(?,?,?,?,?)")
      .run(id, id, `${id}@englishtech.com`, role, hashes[0]);
  }
  const insert = client.database.prepare(
    "INSERT INTO lessons(id,student_id,teacher_id,title,starts_at,ends_at,status,absence_type) VALUES(?,?,?,?,?,?,?,?)",
  );
  const add = (id, month, day, status, absenceType = null, other = false) =>
    insert.run(
      id,
      other ? "other-s" : "student",
      other ? "other-t" : "teacher",
      "Aula de teste",
      `2026-${month}-${day}T21:00:00.000Z`,
      `2026-${month}-${day}T22:00:00.000Z`,
      status,
      absenceType,
    );
  add("oct", "10", "01", "completed");
  add("origin", "10", "10", "cancelled-by-teacher");
  add("completed", "11", "01", "completed");
  add("absent", "11", "02", "student-absent");
  add("late", "11", "03", "absence-reported", "counted");
  add("replacement", "11", "04", "completed");
  add("scheduled", "11", "05", "scheduled");
  add("other", "11", "06", "completed", null, true);
  client.database
    .prepare(
      "INSERT INTO lesson_replacements(original_lesson_id,replacement_lesson_id,scheduled_by,scheduled_at) VALUES(?,?,?,?)",
    )
    .run("origin", "replacement", "admin", "2026-10-15T12:00:00.000Z");
  const filters = { year: 2026, month: 11, studentId: "", teacherId: "" };
  for (const user of users) {
    const session = await client.login(user.email, "123456");
    const lessons = await client.getLessons(session.token);
    assert.equal(client.monthlySummary(lessons, filters).counted, user.role === "admin" ? 5 : 4);
    assert.equal(
      client.monthlySummary(lessons, { ...filters, studentId: "student", teacherId: "teacher" })
        .counted,
      4,
    );
    const october = client.monthlySummary(lessons, { ...filters, month: 10 });
    assert.equal(october.counted, 1);
    assert.equal(october.pendingReplacements, 0);
    assert.equal(client.monthlySummary(lessons, { ...filters, month: 12 }).counted, 0);
    if (user.role !== "admin") {
      assert.equal(
        lessons.some((l) => l.id === "other"),
        false,
      );
    }
  }
});

test("Axios cancela por motivo administrativo e reflete histórico, avisos, reposição e contabilização", async (t) => {
  const client = await fixture(t);
  const admin = await client.login("admin@example.test", "123456");
  const now = Date.now();
  for (const [id, delta] of [
    ["admin-teacher", 48 * 3600_000],
    ["admin-student", 3600_000],
  ]) {
    client.database
      .prepare(
        "INSERT INTO lessons(id,student_id,teacher_id,title,starts_at,ends_at) VALUES(?,?,?,?,?,?)",
      )
      .run(
        id,
        "student",
        "teacher",
        "Teste",
        new Date(now + delta).toISOString(),
        new Date(now + delta + 3600_000).toISOString(),
      );
  }
  assert.equal(
    (await client.cancelLessonByAdmin(admin.token, "admin-teacher", "teacher-cancellation")).status,
    "cancelled-by-teacher",
  );
  assert.equal(
    (await client.cancelLessonByAdmin(admin.token, "admin-student", "student-absence")).absenceType,
    "counted",
  );
  const history = await client.api.get("/history", {
    headers: { Authorization: `Bearer ${admin.token}` },
  });
  assert.equal(history.data.events.length, 2);
  assert.equal(
    history.data.events.every((e) => e.actorId === "admin"),
    true,
  );
  const load = createLoader();
  const { getCountedLessonCount, getReplacementPendingCount } = load(
    path.resolve(__dirname, "../src/utils/lessonCalculations.ts"),
  );
  for (const user of users.slice(0, 2)) {
    const session = await client.login(user.email, "123456");
    const lessons = await client.getLessons(session.token);
    assert.equal(getCountedLessonCount(lessons), 1);
    assert.equal(getReplacementPendingCount(lessons), 1);
    assert.equal((await client.getNotifications(session.token)).notifications.length, 2);
  }
});

test("Axios entrega avisos de criação/edição com horários anterior/novo e ignora edição sem mudança", async (t) => {
  const client = await fixture(t);
  const admin = await client.login("admin@example.test", "123456");
  const created = await client.createLesson(admin.token, {
    studentId: "student",
    teacherId: "teacher",
    date: "10/12/2099",
    time: "18:00",
  });
  const updated = await client.updateLesson(admin.token, created.id, {
    date: "11/12/2099",
    time: "19:00",
  });
  await client.updateLesson(admin.token, created.id, { date: "11/12/2099", time: "19:00" });
  for (const user of users.slice(0, 2)) {
    const session = await client.login(user.email, "123456");
    const page = await client.getNotifications(session.token);
    assert.equal(page.notifications.length, 2);
    assert.equal(page.unreadCount, 2);
    const change = page.notifications.find((n) => n.previousStartsAt);
    assert.equal(change.previousStartsAt, created.startsAt);
    assert.equal(change.previousEndsAt, created.endsAt);
    assert.equal(change.startsAt, updated.startsAt);
    assert.equal(change.endsAt, updated.endsAt);
  }
  assert.equal((await client.getNotifications(admin.token)).notifications.length, 0);
});

test("serviço de avisos aceita legado e recusa horários anteriores incompletos ou intervalos inválidos", async () => {
  const client = services("http://127.0.0.1:3000");
  const notice = {
    id: "n",
    lessonId: "l",
    title: "Aviso",
    message: "Mensagem",
    startsAt: "2099-11-05T21:00:00Z",
    createdAt: "2026-11-05T12:00:00Z",
    readAt: null,
  };
  let metadata = {};
  client.api.defaults.adapter = async (config) => ({
    data: { notifications: [{ ...notice, ...metadata }], unreadCount: 1, nextOffset: null },
    status: 200,
    statusText: "OK",
    headers: {},
    config,
  });
  assert.equal((await client.getNotifications("token")).notifications.length, 1);
  for (const invalid of [
    { endsAt: "invalid" },
    { endsAt: notice.startsAt },
    { endsAt: "2099-11-05T22:00:00Z", previousStartsAt: "2099-11-04T21:00:00Z" },
    { previousStartsAt: "2099-11-04T21:00:00Z", previousEndsAt: "2099-11-04T22:00:00Z" },
    {
      endsAt: "2099-11-05T22:00:00Z",
      previousStartsAt: "2099-11-04T21:00:00Z",
      previousEndsAt: "2099-11-04T20:00:00Z",
    },
  ]) {
    metadata = invalid;
    await assert.rejects(client.getNotifications("token"), /avisos inválida/);
  }
});

test("erro de consulta não apresenta orientação de senha na agenda", () => {
  const client = services("http://127.0.0.1:3000");
  const error = new axios.AxiosError("Bad request", undefined, undefined, undefined, {
    status: 400,
    data: {},
    headers: {},
    config: {},
  });
  assert.match(client.getApiErrorMessage(error, "agenda"), /consulta/);
  assert.match(client.getApiErrorMessage(error, "login"), /e-mail e senha/);
});
