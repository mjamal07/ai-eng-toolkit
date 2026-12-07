import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkTarget, install, parseArgs } from "../scripts/install.mjs";

const TOOLKIT_ROOT = fileURLToPath(new URL("..", import.meta.url));
const INSTALL_SCRIPT = join(TOOLKIT_ROOT, "scripts", "install.mjs");

const CORE_FILES = [
  ".cursor/rules/coding-standards.mdc",
  ".cursor/rules/testing.mdc",
  ".cursor/commands/gen-tests.md",
  ".cursor/commands/plan-feature.md",
  ".cursor/commands/pr-description.md",
  ".cursor/commands/review.md",
  ".cursor/hooks/block-dangerous.mjs",
  ".cursor/hooks/confirm-writes.mjs",
  ".cursor/hooks/format-and-lint.mjs",
  ".cursor/hooks/lib/edit-marker.mjs",
  ".cursor/hooks/typecheck-and-test.mjs",
  ".cursor/hooks.json",
  ".agents/skills/code-review/SKILL.md",
  ".agents/skills/code-review/references/checklist.md",
];

const MCP_FILES = [
  ".cursor/mcp.json",
  "mcp-server/src/api-client.ts",
  "mcp-server/src/config.ts",
  "mcp-server/src/errors.ts",
  "mcp-server/src/index.ts",
  "mcp-server/src/schemas.ts",
  "mcp-server/src/server.ts",
];

const AGENTS_ENTRY_PREFIX = "AGENTS.md";

let tmp: string;

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "install-test-"));
});

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

/** Lists every file under a folder as sorted, forward-slash relative paths. */
function listFiles(root: string): string[] {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(root, join(entry.parentPath, entry.name)).split("\\").join("/"),
    )
    .sort();
}

function writeTargetFile(rel: string, content: string): void {
  const path = join(tmp, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function readTargetFile(rel: string): string {
  return readFileSync(join(tmp, rel), "utf8");
}

function writePackageJson(pkg: unknown): void {
  writeTargetFile("package.json", JSON.stringify(pkg));
}

/** A package.json that triggers none of the checkTarget package warnings. */
const HEALTHY_PACKAGE = {
  type: "module",
  scripts: { lint: "eslint .", typecheck: "tsc --noEmit", test: "vitest run" },
  devDependencies: { prettier: "^3.0.0", eslint: "^9.0.0" },
};

function hasWarning(warnings: string[], pattern: RegExp): boolean {
  return warnings.some((warning) => pattern.test(warning));
}

describe("parseArgs", () => {
  it("parses a target with --with-mcp and --dry-run", () => {
    expect(parseArgs(["some/dir", "--with-mcp", "--dry-run"])).toEqual({
      target: "some/dir",
      withMcp: true,
      dryRun: true,
      help: false,
    });
  });

  it("returns defaults when given no arguments", () => {
    expect(parseArgs([])).toEqual({
      target: undefined,
      withMcp: false,
      dryRun: false,
      help: false,
    });
  });

  it.each(["--help", "-h"])("sets help for %s", (flag) => {
    expect(parseArgs([flag]).help).toBe(true);
  });

  it("throws on an unknown option", () => {
    expect(() => parseArgs(["dir", "--bogus"])).toThrow();
  });

  it("throws when two targets are given", () => {
    expect(() => parseArgs(["one", "two"])).toThrow();
  });
});

describe("install (core)", () => {
  it("copies exactly the core files", () => {
    install({ target: tmp });

    expect(listFiles(tmp)).toEqual([...CORE_FILES, "AGENTS.md"].sort());
  });

  it("copies files with content identical to the toolkit's", () => {
    install({ target: tmp });

    for (const rel of CORE_FILES) {
      expect(readTargetFile(rel), rel).toBe(
        readFileSync(join(TOOLKIT_ROOT, rel), "utf8"),
      );
    }
  });

  it("copies no test files", () => {
    install({ target: tmp });

    expect(listFiles(tmp).filter((file) => /\.test\./.test(file))).toEqual([]);
  });

  it("reports every copied file as added", () => {
    const result = install({ target: tmp });

    expect(
      result.added.filter((f) => !f.startsWith(AGENTS_ENTRY_PREFIX)),
    ).toEqual(expect.arrayContaining(CORE_FILES));
    expect(result.added).toHaveLength(CORE_FILES.length + 1);
    expect(result.upToDate).toEqual([]);
    expect(result.differs).toEqual([]);
    expect(result.keptOwn).toEqual([]);
  });

  it("writes an AGENTS.md template when missing", () => {
    const result = install({ target: tmp });

    expect(readTargetFile("AGENTS.md")).toContain("TODO");
    expect(result.added.some((f) => f.startsWith(AGENTS_ENTRY_PREFIX))).toBe(
      true,
    );
  });

  it("reports the same files in --dry-run but creates nothing", () => {
    const dry = install({ target: tmp, dryRun: true });

    expect(listFiles(tmp)).toEqual([]);
    expect(dry.dryRun).toBe(true);

    const real = install({ target: tmp });
    expect(dry.added).toEqual(real.added);
  });

  it("never overwrites an existing coding-standards.mdc or AGENTS.md", () => {
    writeTargetFile(".cursor/rules/coding-standards.mdc", "my own rule");
    writeTargetFile("AGENTS.md", "my own agents file");

    const result = install({ target: tmp });

    expect(readTargetFile(".cursor/rules/coding-standards.mdc")).toBe(
      "my own rule",
    );
    expect(readTargetFile("AGENTS.md")).toBe("my own agents file");
    expect(result.differs).toContain(".cursor/rules/coding-standards.mdc");
    expect(result.keptOwn).toEqual(["AGENTS.md"]);
    expect(result.differs).not.toContain("AGENTS.md");
    expect(result.upToDate).not.toContain("AGENTS.md");
    expect(result.added).not.toContain(".cursor/rules/coding-standards.mdc");
    expect(result.added.some((f) => f.startsWith(AGENTS_ENTRY_PREFIX))).toBe(
      false,
    );
  });

  it("reports everything as up to date, with no file warnings, on a second run", () => {
    install({ target: tmp });
    const second = install({ target: tmp });

    expect(second.added).toEqual([]);
    expect(second.upToDate.sort()).toEqual([...CORE_FILES].sort());
    expect(second.differs).toEqual([]);
    expect(second.keptOwn).toEqual(["AGENTS.md"]);
    expect(
      hasWarning(second.warnings, /NOT wired up|NOT registered|differs/),
    ).toBe(false);
  });

  it("lists a modified .cursor/hooks.json as differing and warns the hooks are NOT wired up", () => {
    writeTargetFile(".cursor/hooks.json", '{"version":1}');

    const result = install({ target: tmp });

    expect(readTargetFile(".cursor/hooks.json")).toBe('{"version":1}');
    expect(result.differs).toEqual([".cursor/hooks.json"]);
    expect(result.upToDate).not.toContain(".cursor/hooks.json");
    expect(hasWarning(result.warnings, /NOT wired up/)).toBe(true);
  });

  it("does not warn about an identical .cursor/hooks.json", () => {
    writeTargetFile(
      ".cursor/hooks.json",
      readFileSync(join(TOOLKIT_ROOT, ".cursor/hooks.json"), "utf8"),
    );

    const result = install({ target: tmp });

    expect(result.upToDate).toContain(".cursor/hooks.json");
    expect(result.differs).toEqual([]);
    expect(hasWarning(result.warnings, /NOT wired up/)).toBe(false);
  });

  it("lists a modified hook script as differing, keeps it and does not warn", () => {
    const script = ".cursor/hooks/block-dangerous.mjs";
    writeTargetFile(script, "// my own hook");

    const result = install({ target: tmp });

    expect(readTargetFile(script)).toBe("// my own hook");
    expect(result.differs).toEqual([script]);
    expect(result.upToDate).not.toContain(script);
    expect(hasWarning(result.warnings, /NOT wired up|NOT registered/)).toBe(
      false,
    );
  });

  it("never compares AGENTS.md, even when it matches the template", () => {
    install({ target: tmp });
    const second = install({ target: tmp });

    expect(second.keptOwn).toEqual(["AGENTS.md"]);
    expect(second.upToDate).not.toContain("AGENTS.md");
    expect(second.differs).not.toContain("AGENTS.md");
  });

  it("throws when the target folder does not exist", () => {
    expect(() => install({ target: join(tmp, "missing") })).toThrow();
  });

  it("throws when the target is a file, not a folder", () => {
    writeTargetFile("a-file", "x");

    expect(() => install({ target: join(tmp, "a-file") })).toThrow();
  });

  it("throws when no target is given", () => {
    expect(() => install({})).toThrow();
  });

  it("throws when the target is the toolkit root", () => {
    expect(() => install({ target: TOOLKIT_ROOT })).toThrow();
  });
});

describe("install --with-mcp", () => {
  it("also copies .cursor/mcp.json and mcp-server/src without test files", () => {
    install({ target: tmp, withMcp: true });

    const files = listFiles(tmp);
    expect(files).toEqual([...CORE_FILES, ...MCP_FILES, "AGENTS.md"].sort());
    expect(files.filter((file) => /\.test\./.test(file))).toEqual([]);
  });

  it("copies the MCP files with content identical to the toolkit's", () => {
    install({ target: tmp, withMcp: true });

    for (const rel of MCP_FILES) {
      expect(readTargetFile(rel), rel).toBe(
        readFileSync(join(TOOLKIT_ROOT, rel), "utf8"),
      );
    }
  });

  it("does not copy MCP files without the flag", () => {
    install({ target: tmp });

    expect(existsSync(join(tmp, "mcp-server"))).toBe(false);
    expect(existsSync(join(tmp, ".cursor/mcp.json"))).toBe(false);
  });

  it("lists a modified .cursor/mcp.json as differing and warns it is NOT registered", () => {
    writeTargetFile(".cursor/mcp.json", "{}");

    const result = install({ target: tmp, withMcp: true });

    expect(readTargetFile(".cursor/mcp.json")).toBe("{}");
    expect(result.differs).toContain(".cursor/mcp.json");
    expect(hasWarning(result.warnings, /NOT registered/)).toBe(true);
  });

  it("does not warn about an identical .cursor/mcp.json", () => {
    writeTargetFile(
      ".cursor/mcp.json",
      readFileSync(join(TOOLKIT_ROOT, ".cursor/mcp.json"), "utf8"),
    );

    const result = install({ target: tmp, withMcp: true });

    expect(result.upToDate).toContain(".cursor/mcp.json");
    expect(hasWarning(result.warnings, /NOT registered/)).toBe(false);
  });

  it('warns when package.json has no "type": "module"', () => {
    writePackageJson({ ...HEALTHY_PACKAGE, type: undefined });

    const result = install({ target: tmp, withMcp: true });

    expect(hasWarning(result.warnings, /"type": "module"/)).toBe(true);
  });

  it('does not warn about "type": "module" when it is set', () => {
    writePackageJson(HEALTHY_PACKAGE);

    const result = install({ target: tmp, withMcp: true });

    expect(hasWarning(result.warnings, /"type": "module"/)).toBe(false);
  });

  it('does not warn about "type": "module" without --with-mcp', () => {
    writePackageJson({ ...HEALTHY_PACKAGE, type: undefined });

    const result = install({ target: tmp });

    expect(hasWarning(result.warnings, /"type": "module"/)).toBe(false);
  });
});

describe("checkTarget warnings", () => {
  it("warns when there is no .git", () => {
    expect(hasWarning(checkTarget(tmp), /Git repository/)).toBe(true);
  });

  it("does not warn about Git when .git exists", () => {
    mkdirSync(join(tmp, ".git"));

    expect(hasWarning(checkTarget(tmp), /Git repository/)).toBe(false);
  });

  it("warns when there is no package.json", () => {
    expect(hasWarning(checkTarget(tmp), /No package\.json/)).toBe(true);
  });

  it("warns when package.json is not valid JSON", () => {
    writeTargetFile("package.json", "{ not json");

    expect(hasWarning(checkTarget(tmp), /not valid JSON/)).toBe(true);
  });

  it("warns about each missing lint, typecheck and test script", () => {
    writePackageJson({ ...HEALTHY_PACKAGE, scripts: {} });

    const warnings = checkTarget(tmp);

    expect(hasWarning(warnings, /missing scripts: lint, typecheck, test/)).toBe(
      true,
    );
  });

  it("names only the scripts that are missing", () => {
    writePackageJson({
      ...HEALTHY_PACKAGE,
      scripts: { lint: "eslint .", test: "vitest run" },
    });

    const warnings = checkTarget(tmp);

    expect(hasWarning(warnings, /missing scripts: typecheck(\.|$)/)).toBe(true);
  });

  it('warns about npm\'s "no test specified" placeholder', () => {
    writePackageJson({
      ...HEALTHY_PACKAGE,
      scripts: {
        ...HEALTHY_PACKAGE.scripts,
        test: 'echo "Error: no test specified" && exit 1',
      },
    });

    expect(hasWarning(checkTarget(tmp), /placeholder/)).toBe(true);
  });

  it("warns when prettier and eslint are not installed", () => {
    writePackageJson({ ...HEALTHY_PACKAGE, devDependencies: {} });

    const warnings = checkTarget(tmp);

    expect(hasWarning(warnings, /^prettier is not installed/)).toBe(true);
    expect(hasWarning(warnings, /^eslint is not installed/)).toBe(true);
  });

  it("accepts prettier and eslint listed in dependencies", () => {
    writePackageJson({
      ...HEALTHY_PACKAGE,
      devDependencies: {},
      dependencies: { prettier: "^3.0.0", eslint: "^9.0.0" },
    });

    const warnings = checkTarget(tmp);

    expect(hasWarning(warnings, /is not installed/)).toBe(false);
  });

  it("gives no package warnings for a healthy package.json", () => {
    mkdirSync(join(tmp, ".git"));
    writePackageJson(HEALTHY_PACKAGE);

    const warnings = checkTarget(tmp);

    expect(
      hasWarning(warnings, /package\.json|not installed|placeholder/),
    ).toBe(false);
  });
});

describe("CLI", () => {
  function runCli(args: string[]) {
    return spawnSync(process.execPath, [INSTALL_SCRIPT, ...args], {
      encoding: "utf8",
      cwd: tmp,
    });
  }

  it("exits 0 for --help", () => {
    const result = runCli(["--help"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Usage");
  });

  it("exits 1 and prints 'install failed' for an unknown option", () => {
    const result = runCli(["--bogus"]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("install failed");
  });

  it("installs into a target folder and exits 0", () => {
    const result = runCli([tmp, "--dry-run"]);

    expect(result.status).toBe(0);
    expect(listFiles(tmp)).toEqual([]);
  });

  it("prints the MCP install step when --with-mcp and a package is missing", () => {
    writePackageJson({
      ...HEALTHY_PACKAGE,
      dependencies: {
        "@modelcontextprotocol/sdk": "^1.0.0",
        zod: "^4.0.0",
      },
    });

    const result = runCli([tmp, "--with-mcp", "--dry-run"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      "  6. npm i @modelcontextprotocol/sdk zod && npm i -D tsx",
    );
    expect(result.stdout).toContain(
      "  7. Check the MCPs tab shows 'tasks' with a green dot",
    );
  });

  it("omits the MCP install step when --with-mcp and every package is already declared", () => {
    writePackageJson({
      ...HEALTHY_PACKAGE,
      dependencies: {
        "@modelcontextprotocol/sdk": "^1.0.0",
        zod: "^4.0.0",
      },
      devDependencies: {
        ...HEALTHY_PACKAGE.devDependencies,
        tsx: "^4.0.0",
      },
    });

    const result = runCli([tmp, "--with-mcp", "--dry-run"]);

    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain(
      "npm i @modelcontextprotocol/sdk zod && npm i -D tsx",
    );
    expect(result.stdout).toContain(
      "  6. Check the MCPs tab shows 'tasks' with a green dot",
    );
  });

  it("prints the lint/typecheck/test prerequisite as the first next step", () => {
    const result = runCli([tmp, "--dry-run"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      "Next steps:\n  1. Make sure npm run lint, npm run typecheck and npm test already work in this project. The kit's hooks run them.\n  2. Fill in the TODOs in AGENTS.md",
    );
  });
});
