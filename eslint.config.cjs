const Module = require("module");
const path = require("path");

// typescript-eslint 8 still loads the TypeScript 6 compiler API.
// The repo compiler stays on TypeScript 7; point only those packages at typescript6.
const ts6Entry = require.resolve("typescript6");
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  const filename = parent && parent.filename;
  const fromDependency =
    filename &&
    filename.includes(`${path.sep}node_modules${path.sep}`) &&
    !filename.includes(
      `${path.sep}node_modules${path.sep}typescript${path.sep}`,
    ) &&
    !filename.includes(
      `${path.sep}node_modules${path.sep}typescript6${path.sep}`,
    );
  if (request === "typescript" && fromDependency) {
    return ts6Entry;
  }
  return resolveFilename.call(this, request, parent, isMain, options);
};

const js = require("@eslint/js");
const { defineConfig } = require("eslint/config");
const tseslint = require("typescript-eslint");

module.exports = defineConfig(
  {
    files: ["**/*.{js,ts}"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
  },
  {
    files: ["eslint.config.cjs"],
    languageOptions: {
      sourceType: "commonjs",
    },
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
);
