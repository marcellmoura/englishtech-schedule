const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const vm = require("node:vm");
const ts = require("typescript");

function createLoader(environment = {}) {
  const modules = new Map();

  function load(file) {
    if (modules.has(file)) {
      return modules.get(file).exports;
    }
    const module = { exports: {} };
    modules.set(file, module);
    const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const localRequire = createRequire(file);
    vm.runInNewContext(
      code,
      {
        module,
        exports: module.exports,
        Error,
        process: { env: { ...process.env, ...environment } },
        require(name) {
          if (name.startsWith(".")) {
            return load(path.resolve(path.dirname(file), `${name}.ts`));
          }

          return localRequire(name);
        },
      },
      { filename: file },
    );

    return module.exports;
  }

  return load;
}

module.exports = { createLoader };
