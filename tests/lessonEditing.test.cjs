const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

function harness(getLessons, writes = {}) {
  let session = { token: "session-a", user: { role: "student" } };
  const slots = [];
  let cursor = 0;
  let effect;
  let cleanup;
  const react = {
    createContext: () => ({ Provider: "LessonsProvider" }),
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) {
        slots[index] = initial;
      }

      return [
        slots[index],
        (update) => {
          slots[index] = typeof update === "function" ? update(slots[index]) : update;
        },
      ];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in slots)) {
        slots[index] = { current: initial };
      }

      return slots[index];
    },
    useCallback: (callback) => callback,
    useEffect: (callback) => {
      effect = callback;
    },
  };
  const module = { exports: {} };
  const file = path.resolve(__dirname, "../src/contexts/LessonsContext.tsx");
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, {
    exports: module.exports,
    AbortController,
    require(name) {
      if (name === "react") {
        return react;
      }
      if (name === "./AuthContext") {
        return { useAuth: () => ({ session }) };
      }
      if (name === "../services/lessonService") {
        return {
          getLessons,
          createLesson: writes.create,
          updateLesson: writes.update,
          reportAbsence: writes.absence,
          cancelLessonByTeacher: writes.cancel,
          cancelLessonByAdmin: writes.adminCancel,
          registerLessonResult: writes.result,
          scheduleReplacement: writes.replacement,
          getLessonWriteErrorMessage: (error) => error.message,
        };
      }
      if (name === "../services/api") {
        return { getApiErrorMessage: (error) => error.message };
      }

      return require(name);
    },
  });

  return {
    read() {
      cursor = 0;

      return module.exports.LessonsProvider({ children: null }).props.value;
    },
    runEffect() {
      cleanup?.();
      cleanup = effect();
    },
    setSession(value) {
      session = value;
    },
    close() {
      cleanup?.();
    },
  };
}

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

const lesson = { id: "lesson", status: "scheduled" };

test("carrega agenda remota sem usar mocks e controla carregamento", async () => {
  let finish;
  const h = harness(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  assert.equal(h.read().lessons.length, 0);
  h.runEffect();
  assert.equal(h.read().isLoading, true);
  finish([lesson]);
  await flush();
  assert.equal(h.read().lessons[0].id, "lesson");
  assert.equal(h.read().isLoading, false);
  h.close();
});

test("erro não vira agenda fictícia e permite tentar novamente", async () => {
  let fail = true;
  const h = harness(async () => {
    if (fail) {
      throw new Error("Falha de rede");
    }

    return [lesson];
  });
  h.read();
  h.runEffect();
  await flush();
  assert.equal(h.read().errorMessage, "Falha de rede");
  assert.equal(h.read().lessons.length, 0);
  fail = false;
  await h.read().reloadLessons();
  assert.equal(h.read().errorMessage, "");
  assert.equal(h.read().lessons.length, 1);
  h.close();
});

test("troca de sessão esconde dados anteriores e ignora resposta atrasada", async () => {
  const requests = [];
  const h = harness(
    (token, signal) => new Promise((resolve) => requests.push({ token, signal, resolve })),
  );
  h.read();
  h.runEffect();
  h.setSession({ token: "session-b", user: { role: "student" } });
  assert.equal(h.read().lessons.length, 0);
  h.runEffect();
  assert.equal(requests[0].signal.aborted, true);
  requests[0].resolve([{ id: "previous-user" }]);
  await flush();
  assert.equal(h.read().lessons.length, 0);
  requests[1].resolve([{ id: "current-user" }]);
  await flush();
  assert.equal(h.read().lessons[0].id, "current-user");
  h.close();
});

test("logout limpa agenda e cancela consulta em andamento", async () => {
  let signal;
  let finish;
  const h = harness((_token, value) => {
    signal = value;

    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  h.read();
  h.runEffect();
  h.setSession(null);
  h.read();
  h.runEffect();
  assert.equal(signal.aborted, true);
  finish([lesson]);
  await flush();
  assert.equal(h.read().lessons.length, 0);
  assert.equal(h.read().isLoading, false);
  h.close();
});

test("agenda vazia é válida e não recebe dados de demonstração locais", async () => {
  const h = harness(async () => []);
  h.read();
  h.runEffect();
  await flush();
  assert.equal(h.read().lessons.length, 0);
  assert.equal(h.read().errorMessage, "");
  assert.equal(h.read().isLoading, false);
  h.close();
});

test("operações ainda locais não simulam gravação na agenda remota", async () => {
  const h = harness(async () => [lesson]);
  h.read();
  h.runEffect();
  await flush();
  const context = h.read();
  assert.equal(context.canRegisterResults, false);
  for (const name of [
    "reportAbsence",
    "cancelLessonByTeacher",
    "markLessonCompleted",
    "markStudentAbsent",
  ]) {
    context[name]("lesson");
  }
  assert.equal(
    (
      await context.createLesson({
        date: "12/11/2099",
        time: "18:00",
        studentId: "s",
        teacherId: "t",
      })
    ).success,
    false,
  );
  assert.equal(
    (await context.updateLesson("lesson", { date: "12/11/2099", time: "18:00" })).success,
    false,
  );
  assert.equal(h.read().lessons[0].status, "scheduled");
  assert.equal(h.read().lessons.length, 1);
  h.close();
});

test("administrativo só atualiza agenda após confirmação da API", async () => {
  let finish;
  const h = harness(async () => [], {
    create: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  h.setSession({ token: "admin-token", user: { role: "admin" } });
  h.read();
  h.runEffect();
  await flush();
  assert.equal(h.read().canManageLessons, true);
  const pending = h
    .read()
    .createLesson({ studentId: "s", teacherId: "t", date: "12/11/2099", time: "18:00" });
  assert.equal(h.read().lessons.length, 0);
  finish({ id: "persisted", startsAt: "2099-11-12T21:00:00.000Z" });
  assert.equal((await pending).success, true);
  assert.equal(h.read().lessons[0].id, "persisted");
  assert.equal(h.read().canRegisterResults, false);
  h.close();
});

test("falha de gravação preserva agenda e devolve mensagem sem simular sucesso", async () => {
  const h = harness(async () => [lesson], {
    update: async () => {
      throw new Error("Conflito de horário");
    },
  });
  h.setSession({ token: "admin-token", user: { role: "admin" } });
  h.read();
  h.runEffect();
  await flush();
  const result = await h.read().updateLesson("lesson", { date: "12/11/2099", time: "18:00" });
  assert.equal(result.success, false);
  assert.equal(result.message, "Conflito de horário");
  assert.equal(h.read().lessons[0].id, "lesson");
  h.close();
});

test("resposta de gravação antiga não contamina a sessão seguinte", async () => {
  let finish;
  const h = harness(async () => [], {
    create: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  h.setSession({ token: "admin-token", user: { role: "admin" } });
  h.read();
  h.runEffect();
  await flush();
  const pending = h
    .read()
    .createLesson({ studentId: "s", teacherId: "t", date: "12/11/2099", time: "18:00" });
  h.setSession({ token: "another-token", user: { role: "student" } });
  h.read();
  h.runEffect();
  finish({ id: "previous-session" });
  assert.equal((await pending).success, false);
  assert.equal(h.read().lessons.length, 0);
  h.close();
});

test("atualização concorrente não apaga a confirmação de cadastro", async () => {
  let finishSave;
  let finishRead;
  let readSignal;
  let calls = 0;
  const h = harness(
    (_token, signal) => {
      if (++calls === 1) {
        return Promise.resolve([{ id: "existing", startsAt: "2099-11-01T21:00:00Z" }]);
      }
      readSignal = signal;

      return new Promise((resolve) => {
        finishRead = resolve;
      });
    },
    {
      create: () =>
        new Promise((resolve) => {
          finishSave = resolve;
        }),
    },
  );
  h.setSession({ token: "admin-token", user: { role: "admin" } });
  h.read();
  h.runEffect();
  await flush();
  const saving = h
    .read()
    .createLesson({ studentId: "s", teacherId: "t", date: "12/11/2099", time: "18:00" });
  const refreshing = h.read().reloadLessons();
  finishSave({ id: "saved", startsAt: "2099-11-12T21:00:00Z" });
  assert.equal((await saving).success, true);
  assert.equal(readSignal.aborted, true);
  finishRead([{ id: "existing", startsAt: "2099-11-01T21:00:00Z" }]);
  await refreshing;
  assert.equal(h.read().lessons.length, 2);
  assert.equal(h.read().lessons[1].id, "saved");
  h.close();
});

test("ausência aguarda API, mantém ações do professor bloqueadas e usa resultado remoto", async () => {
  let finish;
  const original = { ...lesson, studentId: "s", startsAt: "2099-11-05T21:00:00Z" };
  const h = harness(async () => [original], {
    absence: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  h.setSession({ token: "student-token", user: { id: "s", role: "student" } });
  h.read();
  h.runEffect();
  await flush();
  assert.equal(h.read().canReportAbsence, true);
  assert.equal(h.read().canRegisterResults, false);
  const pending = h.read().reportAbsence("lesson");
  assert.equal(h.read().lessons[0].status, "scheduled");
  finish({ ...original, status: "absence-reported", absenceType: "counted" });
  assert.equal((await pending).success, true);
  assert.equal(h.read().lessons[0].absenceType, "counted");
  h.close();
});

test("ausência com falha não altera status; outro aluno não envia pedido", async () => {
  let calls = 0;
  const h = harness(async () => [{ ...lesson, studentId: "s" }], {
    absence: async () => {
      calls++;
      throw new Error("Falha de rede");
    },
  });
  h.setSession({ token: "student-token", user: { id: "s", role: "student" } });
  h.read();
  h.runEffect();
  await flush();
  const result = await h.read().reportAbsence("lesson");
  assert.equal(result.success, false);
  assert.equal(result.message, "Falha de rede");
  assert.equal(h.read().lessons[0].status, "scheduled");
  h.setSession({ token: "student-token", user: { id: "another", role: "student" } });
  assert.equal((await h.read().reportAbsence("lesson")).success, false);
  assert.equal(calls, 1);
  h.close();
});

test("cancelamento docente aguarda confirmação e atualiza somente a aula escolhida", async () => {
  let finish;
  let received;
  const original = { ...lesson, teacherId: "t", startsAt: "2099-11-05T21:00:00Z" };
  const h = harness(async () => [original, { ...original, id: "second" }], {
    cancel: (token, id) => {
      received = [token, id];

      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  });
  h.setSession({ token: "teacher-token", user: { id: "t", role: "teacher" } });
  h.read();
  h.runEffect();
  await flush();
  assert.equal(h.read().canCancelLessons, true);
  assert.equal(h.read().canRegisterResults, true);
  const pending = h.read().cancelLessonByTeacher("second");
  assert.equal(h.read().lessons[1].status, "scheduled");
  assert.deepEqual(received, ["teacher-token", "second"]);
  finish({ ...original, id: "second", status: "cancelled-by-teacher" });
  assert.equal((await pending).success, true);
  assert.equal(h.read().lessons[0].status, "scheduled");
  assert.equal(h.read().lessons[1].status, "cancelled-by-teacher");
  h.close();
});

test("falha de cancelamento mantém aula; professor de outra aula não envia pedido", async () => {
  let calls = 0;
  const h = harness(async () => [{ ...lesson, teacherId: "t" }], {
    cancel: async () => {
      calls++;
      throw new Error("Sem rede");
    },
  });
  h.setSession({ token: "teacher-token", user: { id: "t", role: "teacher" } });
  h.read();
  h.runEffect();
  await flush();
  const result = await h.read().cancelLessonByTeacher("lesson");
  assert.equal(result.success, false);
  assert.equal(result.message, "Sem rede");
  assert.equal(h.read().lessons[0].status, "scheduled");
  h.setSession({ token: "teacher-token", user: { id: "other", role: "teacher" } });
  assert.equal((await h.read().cancelLessonByTeacher("lesson")).success, false);
  assert.equal(calls, 1);
  h.close();
});

test("resposta tardia de cancelamento não modifica a próxima sessão", async () => {
  let finish;
  const h = harness(async () => [{ ...lesson, teacherId: "t" }], {
    cancel: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  h.setSession({ token: "teacher-token", user: { id: "t", role: "teacher" } });
  h.read();
  h.runEffect();
  await flush();
  const pending = h.read().cancelLessonByTeacher("lesson");
  h.setSession(null);
  h.read();
  h.runEffect();
  finish({ ...lesson, status: "cancelled-by-teacher" });
  assert.equal((await pending).success, false);
  assert.equal(h.read().lessons.length, 0);
  h.close();
});

for (const [method, status] of [
  ["markLessonCompleted", "completed"],
  ["markStudentAbsent", "student-absent"],
]) {
  test(`${method} aguarda API e confirma status do registro escolhido`, async () => {
    let finish;
    let received;
    const original = { ...lesson, teacherId: "t", startsAt: "2000-01-01T21:00:00Z" };
    const h = harness(async () => [original], {
      result: (token, id, outcome) => {
        received = [token, id, outcome];

        return new Promise((resolve) => {
          finish = resolve;
        });
      },
    });
    h.setSession({ token: "teacher-token", user: { id: "t", role: "teacher" } });
    h.read();
    h.runEffect();
    await flush();
    const pending = h.read()[method]("lesson");
    assert.equal(h.read().lessons[0].status, "scheduled");
    assert.deepEqual(received, ["teacher-token", "lesson", status]);
    finish({ ...original, status });
    assert.equal((await pending).success, true);
    assert.equal(h.read().lessons[0].status, status);
    h.close();
  });
}

test("erro de resultado não modifica aula e professor de terceiro não envia pedido", async () => {
  let calls = 0;
  const h = harness(async () => [{ ...lesson, teacherId: "t" }], {
    result: async () => {
      calls++;
      throw new Error("Sem rede");
    },
  });
  h.setSession({ token: "teacher-token", user: { id: "t", role: "teacher" } });
  h.read();
  h.runEffect();
  await flush();
  assert.equal((await h.read().markLessonCompleted("lesson")).success, false);
  assert.equal(h.read().lessons[0].status, "scheduled");
  h.setSession({ token: "teacher-token", user: { id: "other", role: "teacher" } });
  assert.equal((await h.read().markStudentAbsent("lesson")).success, false);
  assert.equal(calls, 1);
  h.close();
});

test("reposição confirma original e nova aula juntas, sem substituir dados antes da resposta", async () => {
  let finish;
  const original = { ...lesson, status: "absence-reported", absenceType: "replacement" };
  const h = harness(async () => [original], {
    replacement: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  h.setSession({ token: "admin-token", user: { role: "admin" } });
  h.read();
  h.runEffect();
  await flush();
  const pending = h.read().scheduleReplacement("lesson", { date: "01/12/2099", time: "18:00" });
  assert.equal(h.read().lessons.length, 1);
  assert.equal(h.read().lessons[0].replacementLessonId, undefined);
  finish([
    { ...original, replacementLessonId: "new" },
    { id: "new", status: "scheduled", replacesLessonId: "lesson" },
  ]);
  assert.equal((await pending).success, true);
  assert.equal(h.read().lessons.length, 2);
  assert.equal(h.read().lessons[0].replacementLessonId, "new");
  h.close();
});

test("reposição com erro preserva pendência e aluno não pode agendar", async () => {
  const h = harness(async () => [lesson], {
    replacement: async () => {
      throw new Error("Conflito");
    },
  });
  h.setSession({ token: "admin-token", user: { role: "admin" } });
  h.read();
  h.runEffect();
  await flush();
  assert.equal(
    (await h.read().scheduleReplacement("lesson", { date: "01/12/2099", time: "18:00" })).success,
    false,
  );
  assert.equal(h.read().lessons.length, 1);
  h.setSession({ token: "admin-token", user: { role: "student" } });
  assert.equal(
    (await h.read().scheduleReplacement("lesson", { date: "01/12/2099", time: "18:00" })).success,
    false,
  );
  h.close();
});

test("cancelamento administrativo aguarda API, atualiza status confirmado e preserva erro sem efeito local", async () => {
  const original = { id: "admin-lesson", status: "scheduled", startsAt: "2099-11-05T21:00:00Z" };
  let finish;
  let fail;
  let calls = [];
  const h = harness(async () => [original], {
    adminCancel: (...args) => {
      calls.push(args);

      return new Promise((resolve, reject) => {
        finish = resolve;
        fail = reject;
      });
    },
  });
  h.setSession({ token: "a", user: { id: "admin", role: "admin" } });
  h.read();
  h.runEffect();
  await flush();
  let result = h.read().cancelLessonByAdmin(original.id, "teacher-cancellation");
  assert.equal(h.read().lessons[0].status, "scheduled");
  fail(new Error("Falha API"));
  assert.equal((await result).success, false);
  assert.equal(h.read().lessons[0].status, "scheduled");
  result = h.read().cancelLessonByAdmin(original.id, "student-absence");
  finish({ ...original, status: "absence-reported", absenceType: "counted" });
  assert.equal((await result).success, true);
  assert.equal(h.read().lessons[0].absenceType, "counted");
  assert.deepEqual(calls[1], ["a", original.id, "student-absence"]);
  h.close();
});

test("cancelamento administrativo é bloqueado por perfil/estado e resposta antiga não altera outra sessão", async () => {
  let finish;
  let calls = 0;
  const original = { id: "admin-lesson", status: "scheduled", startsAt: "2099-11-05T21:00:00Z" };
  const h = harness(async () => [original], {
    adminCancel: () => {
      calls++;

      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  });
  h.read();
  h.runEffect();
  await flush();
  assert.equal(
    (await h.read().cancelLessonByAdmin(original.id, "teacher-cancellation")).success,
    false,
  );
  assert.equal(calls, 0);
  h.setSession({ token: "admin", user: { role: "admin" } });
  h.read();
  h.runEffect();
  await flush();
  assert.equal(
    (await h.read().cancelLessonByAdmin("missing", "teacher-cancellation")).success,
    false,
  );
  const result = h.read().cancelLessonByAdmin(original.id, "teacher-cancellation");
  h.setSession({ token: "other", user: { role: "student" } });
  h.read();
  finish({ ...original, status: "cancelled-by-teacher" });
  assert.equal((await result).success, false);
  assert.equal(h.read().lessons.length, 0);
  h.close();
});
