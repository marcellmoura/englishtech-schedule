import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, FlatList, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import axios from "axios";
import { formatCount } from "../utils/formatCount";
import { AppHeader } from "../components/AppHeader";
import { AppButton } from "../components/AppButton";
import { AppSheet } from "../components/AppSheet";
import { FormField } from "../components/FormField";
import { ScreenState } from "../components/ScreenState";
import { useAuth } from "../contexts/AuthContext";
import { useLessons } from "../contexts/LessonsContext";
import {
  createPerson,
  getPeopleError,
  getUsers,
  resetPersonPassword,
  setPersonActive,
  updatePerson,
} from "../services/userService";
import type { AuthUser } from "../types/Auth";
import type { RootStackParamList } from "../types/navigation";
import { layout, typography } from "../theme/tokens";

type Props = NativeStackScreenProps<RootStackParamList, "People">;

type Role = "student" | "teacher";

const roleName = { student: "Aluno", teacher: "Professor", admin: "Administrador" };

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function PeopleScreen({ navigation }: Props) {
  const { session } = useAuth();
  const token = session?.token;
  const currentToken = useRef(token);
  currentToken.current = token;
  const { reloadLessons } = useLessons();
  const [people, setPeople] = useState<AuthUser[]>([]);
  const [owner, setOwner] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "student" | "teacher" | "admin">("all");
  const [accessFilter, setAccessFilter] = useState<"all" | "active" | "inactive">("all");
  const [editor, setEditor] = useState<AuthUser | "new" | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("student");
  const [password, setPassword] = useState("123456");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const pending = useRef(false);
  const alive = useRef(true);
  const generation = useRef(0);
  const abort = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    const request = ++generation.current;
    abort.current?.abort();
    if (!token) {
      setLoading(false);

      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    setLoading(true);
    setError("");
    try {
      const users = await getUsers(token, controller.signal);
      if (request === generation.current) {
        setPeople(users);
        setOwner(token);
      }
    } catch (e) {
      if (request === generation.current && !axios.isCancel(e)) {
        setError(getPeopleError(e));
      }
    } finally {
      if (request === generation.current) {
        setLoading(false);
      }
    }
  }, [token]);
  useEffect(() => {
    alive.current = true;
    setEditor(null);
    setPassword("123456");
    void load();

    return () => {
      alive.current = false;
      generation.current++;
      abort.current?.abort();
    };
  }, [load]);

  function open(person: AuthUser | "new") {
    if (pending.current) {
      return;
    }
    setEditor(person);
    setName(person === "new" ? "" : person.name);
    setEmail(person === "new" ? "" : person.email);
    setRole(person === "new" || person.role === "admin" ? "student" : person.role);
    setPassword("123456");
    setFormError("");
  }

  function close() {
    if (!pending.current) {
      setEditor(null);
      setPassword("123456");
      setFormError("");
    }
  }

  async function mutate(write: (capturedToken: string) => Promise<unknown>, message: string) {
    if (!token || pending.current || !alive.current || currentToken.current !== token) {
      return;
    }
    pending.current = true;
    setSaving(true);
    setFormError("");
    try {
      await write(token);
      if (!alive.current || currentToken.current !== token) {
        return;
      }
      generation.current++;
      abort.current?.abort();
      setEditor(null);
      setPassword("123456");
      await load();
      void reloadLessons();
      if (alive.current && currentToken.current === token) {
        Alert.alert("Pessoas", message);
      }
    } catch (e) {
      if (alive.current && currentToken.current === token) {
        setFormError(getPeopleError(e));
      }
    } finally {
      pending.current = false;
      if (alive.current && currentToken.current === token) {
        setSaving(false);
      }
    }
  }

  function save() {
    if (!editor) {
      return;
    }
    if (
      !name.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      (editor === "new" && password.length < 6)
    ) {
      setFormError("Informe nome, e-mail válido e senha com ao menos 6 caracteres.");

      return;
    }
    const input = { name: name.trim(), email: email.trim().toLowerCase() };
    void mutate(
      (t) =>
        editor === "new"
          ? createPerson(t, { ...input, role, password })
          : updatePerson(t, editor.id, input),
      editor === "new"
        ? "Pessoa cadastrada."
        : "Dados atualizados. Se o e-mail mudou, a pessoa deverá entrar novamente.",
    );
  }

  function confirmAccess(person: AuthUser) {
    Alert.alert(
      person.active ? "Desativar acesso?" : "Reativar acesso?",
      `${person.name}: ${person.active ? "as sessões serão encerradas. Aulas e histórico serão preservados." : "a pessoa poderá entrar novamente com a senha atual."}`,
      [
        { text: "Voltar", style: "cancel" },
        {
          text: person.active ? "Desativar" : "Reativar",
          style: person.active ? "destructive" : "default",
          onPress: () =>
            void mutate((t) => setPersonActive(t, person.id, !person.active), "Acesso atualizado."),
        },
      ],
    );
  }

  function confirmReset(person: AuthUser) {
    Alert.alert(
      "Redefinir senha?",
      `${person.name}: a senha será 123456, seguindo o padrão de demonstração. As sessões atuais serão encerradas. O estado ativo/inativo será mantido.`,
      [
        { text: "Voltar", style: "cancel" },
        {
          text: "Redefinir",
          style: "destructive",
          onPress: () =>
            void mutate(
              (t) => resetPersonPassword(t, person.id, "123456"),
              "Senha redefinida para 123456.",
            ),
        },
      ],
    );
  }

  const ownPeople = owner === token ? people : [];
  const visible = ownPeople.filter(
    (person) =>
      (roleFilter === "all" || person.role === roleFilter) &&
      (accessFilter === "all" || person.active === (accessFilter === "active")) &&
      normalize(`${person.name} ${person.email}`).includes(normalize(search.trim())),
  );
  const editing = editor && editor !== "new" ? editor : null;
  const hasUnsavedChanges = !!editing && (name !== editing.name || email !== editing.email);

  return (
    <SafeAreaView style={layout.screen}>
      <FlatList
        data={error ? [] : visible}
        keyExtractor={(person) => person.id}
        contentContainerStyle={layout.content}
        refreshing={loading}
        onRefresh={() => {
          if (!pending.current) {
            void load();
          }
        }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <AppHeader
              title="Pessoas"
              subtitle="Administração de acessos"
              onBack={() => navigation.goBack()}
              action={
                <AppButton
                  label="+ Pessoa"
                  variant="primary"
                  disabled={saving}
                  onPress={() => open("new")}
                />
              }
            />
            <FormField
              label="Buscar por nome ou e-mail"
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
            />
            <View style={layout.row}>
              {(["all", "student", "teacher", "admin"] as const).map((value) => (
                <AppButton
                  key={value}
                  label={value === "all" ? "Todos" : roleName[value]}
                  variant={roleFilter === value ? "primary" : "secondary"}
                  onPress={() => setRoleFilter(value)}
                />
              ))}
            </View>
            <View style={layout.row}>
              {(["all", "active", "inactive"] as const).map((value) => (
                <AppButton
                  key={value}
                  label={{ all: "Todos os acessos", active: "Ativos", inactive: "Inativos" }[value]}
                  variant={accessFilter === value ? "primary" : "secondary"}
                  onPress={() => setAccessFilter(value)}
                />
              ))}
            </View>
            <ScreenState loading={loading} error={error} onRetry={() => void load()} />
            {!loading && !error ? (
              <Text style={typography.caption}>
                {formatCount(visible.length, "pessoa encontrada", "pessoas encontradas")} ·
                Administradores somente para consulta.
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          !loading && !error ? <ScreenState empty="Nenhuma pessoa para esta busca." /> : undefined
        }
        renderItem={({ item }) => (
          <View style={[layout.surface, { marginTop: 16, gap: 8 }]}>
            <Text style={typography.name}>{item.name}</Text>
            <Text style={typography.body}>{item.email}</Text>
            <Text style={typography.caption}>
              {roleName[item.role]} · {item.active ? "Ativo" : "Inativo"}
            </Text>
            {item.role !== "admin" ? (
              <AppButton
                label="Gerenciar"
                accessibilityLabel={`Gerenciar ${item.name}`}
                disabled={saving}
                onPress={() => open(item)}
              />
            ) : null}
          </View>
        )}
      />
      <AppSheet
        visible={editor !== null}
        title={editor === "new" ? "Cadastrar pessoa" : "Gerenciar pessoa"}
        onClose={close}
      >
        <FormField
          label="Nome"
          value={name}
          onChangeText={setName}
          maxLength={100}
          editable={!saving}
        />
        <FormField
          label="E-mail"
          value={email}
          onChangeText={setEmail}
          maxLength={254}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder="nome@englishtech.com"
          helper="Mantenha o padrão nome@englishtech.com. O e-mail deve ser único."
          editable={!saving}
        />
        {editor === "new" ? (
          <>
            <Text style={typography.name}>Perfil</Text>
            <View style={layout.row}>
              {(["student", "teacher"] as const).map((value) => (
                <AppButton
                  key={value}
                  label={roleName[value]}
                  variant={role === value ? "primary" : "secondary"}
                  disabled={saving}
                  onPress={() => setRole(value)}
                />
              ))}
            </View>
            <FormField
              label="Senha inicial"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              helper="Padrão de demonstração: 123456."
              editable={!saving}
            />
          </>
        ) : editing ? (
          <Text style={typography.caption}>
            {roleName[editing.role]} · {editing.active ? "Ativo" : "Inativo"}. O perfil é preservado
            para manter os vínculos das aulas.
          </Text>
        ) : null}
        <ScreenState error={formError} />
        <AppButton label="Salvar dados" variant="primary" loading={saving} onPress={save} />
        {editing ? (
          <>
            <Text style={typography.caption}>
              {hasUnsavedChanges
                ? "Salve ou descarte as alterações dos campos antes de mudar o acesso ou a senha."
                : "As ações abaixo usam o cadastro salvo."}
            </Text>
            {hasUnsavedChanges ? (
              <AppButton
                label="Descartar alterações dos campos"
                variant="ghost"
                disabled={saving}
                onPress={() => {
                  setName(editing.name);
                  setEmail(editing.email);
                  setFormError("");
                }}
              />
            ) : null}
            <AppButton
              label={editing.active ? "Desativar acesso" : "Reativar acesso"}
              variant={editing.active ? "danger" : "secondary"}
              disabled={saving || hasUnsavedChanges}
              onPress={() => confirmAccess(editing)}
            />
            <AppButton
              label="Redefinir senha para 123456"
              disabled={saving || hasUnsavedChanges}
              onPress={() => confirmReset(editing)}
            />
          </>
        ) : null}
      </AppSheet>
    </SafeAreaView>
  );
}
