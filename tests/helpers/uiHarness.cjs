const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function mountUI(file, props = {}, overrides = {}) {
  const slots = [];
  let cursor = 0;
  let effect;
  let cleanup;
  const react = {
    createContext: () => ({ Provider: "ContextProvider" }),
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) {
        slots[index] = typeof initial === "function" ? initial() : initial;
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
  const cache = new Map();
  const rn = {
    Alert: overrides.__alert,
    StyleSheet: { create: (x) => x, absoluteFill: {} },
    Platform: { OS: "ios" },
    ...Object.fromEntries(
      [
        "ActivityIndicator",
        "FlatList",
        "Modal",
        "KeyboardAvoidingView",
        "Pressable",
        "SafeAreaView",
        "ScrollView",
        "Text",
        "TextInput",
        "View",
        "Image",
      ].map((x) => [x, x]),
    ),
  };

  function load(file) {
    if (cache.has(file)) {
      return cache.get(file).exports;
    }
    const module = { exports: {} };
    cache.set(file, module);
    const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    vm.runInNewContext(
      code,
      {
        module,
        exports: module.exports,
        AbortController,
        Error,
        setInterval: overrides.__timers?.setInterval ?? setInterval,
        clearInterval: overrides.__timers?.clearInterval ?? clearInterval,
        require(name) {
          if (name in overrides) {
            return overrides[name];
          }
          if (name === "react") {
            return react;
          }
          if (name === "react-native") {
            return rn;
          }
          if (name === "react-native-svg") {
            return { __esModule: true, default: "Svg", Path: "Path" };
          }
          if (name === "react-native-safe-area-context") {
            return { SafeAreaView: "SafeAreaView" };
          }
          if (name === "@react-native-community/datetimepicker") {
            return { __esModule: true, default: "DateTimePicker" };
          }
          if (name.startsWith(".")) {
            const base = path.resolve(path.dirname(file), name);
            const next = [".ts", ".tsx", ""].map((ext) => base + ext).find((p) => fs.existsSync(p));

            return load(next);
          }

          return require(name);
        },
      },
      { filename: file },
    );

    return module.exports;
  }

  const exports = load(file);
  const component = exports[overrides.__component ?? path.basename(file, ".tsx")];

  return {
    read() {
      cursor = 0;

      return component(props);
    },
    props(value) {
      props = value;
    },
    run() {
      cleanup?.();
      cleanup = effect?.();
    },
    close() {
      cleanup?.();
    },
  };
}

const pure = new Set([
  "AppButton",
  "AgendaLessonTabs",
  "AppIconButton",
  "LessonListItem",
  "StatusBadge",
  "LessonReplacementInfo",
  "SummaryLine",
  "HistoryEventItem",
  "ScreenState",
  "FormField",
  "BrandLogo",
]);

function nodes(tree) {
  if (Array.isArray(tree)) {
    return tree.flatMap(nodes);
  }
  if (!tree || typeof tree !== "object") {
    return [];
  }
  if ((tree.type === "AppSheet" || tree.type === "Modal") && !tree.props.visible) {
    return [tree];
  }
  if (typeof tree.type === "function" && pure.has(tree.type.name)) {
    return [tree, ...nodes(tree.type(tree.props))];
  }
  if (tree.type === "FlatList") {
    return [
      tree,
      ...nodes(tree.props.ListHeaderComponent),
      ...nodes(tree.props.data.map((item) => tree.props.renderItem({ item }))),
      ...nodes(tree.props.ListEmptyComponent),
      ...nodes(tree.props.ListFooterComponent),
    ];
  }

  return [tree, ...nodes(tree.props?.children)];
}

function textOf(tree) {
  return nodes(tree)
    .filter((node) => node.type === "Text")
    .map((node) =>
      Array.isArray(node.props.children)
        ? node.props.children.filter((x) => typeof x !== "object").join("")
        : node.props.children,
    )
    .join(" ");
}

const button = (tree, label) =>
  nodes(tree).find(
    (n) => n.type === "Pressable" && (n.props.accessibilityLabel === label || textOf(n) === label),
  );

const flush = async () => {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
};

module.exports = { mountUI, nodes, textOf, button, flush };
