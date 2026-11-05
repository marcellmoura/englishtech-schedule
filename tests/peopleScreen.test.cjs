const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { mountUI, nodes, button, flush } = require("./helpers/uiHarness.cjs");

const people = [
  { id: "s", name: "João", email: "joao@englishtech.com", role: "student", active: true },
  { id: "t", name: "Clara", email: "clara@englishtech.com", role: "teacher", active: false },
  { id: "a", name: "Ana", email: "ana@englishtech.com", role: "admin", active: true },
];

function fixture(service = {}) {
  const alerts = [];
  const writes = [];
  const h = mountUI(
    path.resolve(__dirname, "../src/screens/PeopleScreen.tsx"),
    { navigation: { goBack() {} } },
    {
      __alert: {
        alert(...args) {
          alerts.push(args);
        },
      },
      "../contexts/AuthContext": { useAuth: () => ({ session: { token: "token" } }) },
      "../contexts/LessonsContext": { useLessons: () => ({ reloadLessons: async () => {} }) },
      "../components/AppHeader": { AppHeader: "AppHeader" },
      "../components/AppSheet": { AppSheet: "AppSheet" },
      "../services/userService": {
        getUsers: async () => people,
        getPeopleError: (e) => e.message,
        createPerson: async (...args) => writes.push(["create", ...args]),
        updatePerson: async (...args) => writes.push(["update", ...args]),
        setPersonActive: async (...args) => writes.push(["active", ...args]),
        resetPersonPassword: async (...args) => writes.push(["reset", ...args]),
        ...service,
      },
    },
  );
  const tree = () => h.read();
  const list = () => nodes(tree()).find((n) => n.type === "FlatList").props;
  const sheet = () => nodes(tree()).find((n) => n.type === "AppSheet");
  const field = (label) =>
    nodes(sheet()).find((n) => n.type === "TextInput" && n.props.accessibilityLabel === label)
      .props;

  return {
    h,
    tree,
    list,
    sheet,
    field,
    writes,
    alerts,
    async start() {
      tree();
      h.run();
      await flush();
    },
  };
}

test("pessoas busca sem acentos, combina perfil/acesso e não oferece gestão de admin", async () => {
  const f = fixture();
  await f.start();
  assert.equal(f.list().data.length, 3);
  assert.equal(button(f.list().renderItem({ item: people[2] }), "Gerenciar Ana"), undefined);
  const search = nodes(f.tree()).find(
    (n) => n.type === "TextInput" && n.props.accessibilityLabel === "Buscar por nome ou e-mail",
  );
  search.props.onChangeText("joao");
  assert.deepEqual(
    f.list().data.map((p) => p.id),
    ["s"],
  );
  search.props.onChangeText("");
  button(f.tree(), "Professor").props.onPress();
  button(f.tree(), "Inativos").props.onPress();
  assert.deepEqual(
    f.list().data.map((p) => p.id),
    ["t"],
  );
  f.h.close();
});

test("cadastro mantém formulário em erro, bloqueia duplicação e fecha só após confirmação HTTP", async () => {
  let finish;
  let fail;
  let calls = 0;
  const f = fixture({
    createPerson: () => {
      calls++;

      return new Promise((resolve, reject) => {
        finish = resolve;
        fail = reject;
      });
    },
  });
  await f.start();
  const header = f.list().ListHeaderComponent;
  const appHeader = nodes(header).find((n) => n.type === "AppHeader");
  button(appHeader.props.action, "+ Pessoa").props.onPress();
  f.field("Nome").onChangeText("Teste");
  f.field("E-mail").onChangeText("teste@englishtech.com");
  assert.equal(f.field("Senha inicial").value, "123456");
  let save = button(f.sheet(), "Salvar dados").props.onPress;
  save();
  save();
  assert.equal(calls, 1);
  assert.equal(f.sheet().props.visible, true);
  f.sheet().props.onClose();
  assert.equal(f.sheet().props.visible, true);
  fail(new Error("E-mail duplicado"));
  await flush();
  assert.equal(f.field("Nome").value, "Teste");
  assert.equal(f.sheet().props.visible, true);
  button(f.sheet(), "Salvar dados").props.onPress();
  finish({});
  await flush();
  assert.equal(f.sheet().props.visible, false);
  f.h.close();
});

test("desativação e redefinição exigem confirmação e usam a pessoa selecionada", async () => {
  const f = fixture();
  await f.start();
  button(f.tree(), "Gerenciar João").props.onPress();
  button(f.sheet(), "Desativar acesso").props.onPress();
  assert.equal(f.writes.length, 0);
  assert.equal(f.alerts.at(-1)[2][0].style, "cancel");
  f.alerts.at(-1)[2][1].onPress();
  await flush();
  assert.deepEqual(f.writes[0], ["active", "token", "s", false]);
  button(f.tree(), "Gerenciar Clara").props.onPress();
  button(f.sheet(), "Redefinir senha para 123456").props.onPress();
  assert.equal(f.writes.length, 1);
  f.alerts.at(-1)[2][1].onPress();
  await flush();
  assert.deepEqual(f.writes[1], ["reset", "token", "t", "123456"]);
  f.h.close();
});

test("alterações não salvas bloqueiam ações de acesso até descartar e alertas antigos não gravam após sair", async () => {
  const f = fixture();
  await f.start();
  button(f.tree(), "Gerenciar João").props.onPress();
  f.field("Nome").onChangeText("Nome ainda não salvo");
  assert.equal(button(f.sheet(), "Desativar acesso").props.disabled, true);
  assert.equal(button(f.sheet(), "Redefinir senha para 123456").props.disabled, true);
  button(f.sheet(), "Descartar alterações dos campos").props.onPress();
  assert.equal(f.field("Nome").value, "João");
  button(f.sheet(), "Desativar acesso").props.onPress();
  const confirm = f.alerts.at(-1)[2][1].onPress;
  f.h.close();
  confirm();
  await flush();
  assert.equal(f.writes.length, 0);
});
