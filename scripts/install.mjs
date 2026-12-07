#!/usr/bin/env node
// Installs ai-eng-toolkit into another project.
// Never overwrites or deletes files: existing files are kept and reported as
// either identical to the toolkit's (up to date) or different (kept yours).
import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TOOLKIT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// What gets copied. Folders are copied file by file.
const CORE = [
  ".cursor/rules",
  ".cursor/commands",
  ".cursor/hooks",
  ".cursor/hooks.json",
  ".agents/skills/code-review",
];
const MCP = [".cursor/mcp.json", "mcp-server/src"];

const REQUIRED_SCRIPTS = ["lint", "typecheck", "test"];
const MCP_PACKAGES = ["@modelcontextprotocol/sdk", "zod", "tsx"];
const TEST_FILE = /\.test\.[cm]?[jt]s$/;

const HELP = `Usage: node scripts/install.mjs <target-folder> [--with-mcp] [--dry-run]
  
  Copies ai-eng-toolkit into another project. Existing files are never overwritten.
  
    --with-mcp   Also copy the tasks MCP server and .cursor/mcp.json
    --dry-run    Show what would happen, without changing anything
    --help       Show this help`;

const AGENTS_TEMPLATE = `# AGENTS.md
  
  TODO: one or two sentences on what this project is.
  
  ## Stack
  - TODO: language, framework, Node version
  
  ## Folder map
  - TODO: the main folders and what lives in each
  
  ## Commands
  - Lint: \`npm run lint\`
  - Typecheck: \`npm run typecheck\`
  - Tests: \`npm test\`
  - Format: \`npm run format\` (after editing files by hand)
  
  ## AI toolkit
  This repo uses ai-eng-toolkit: rules in \`.cursor/rules/\`, commands in
  \`.cursor/commands/\`, the review skill in \`.agents/skills/code-review/\`,
  and safety hooks in \`.cursor/hooks/\`.
  `;

export function parseArgs(argv) {
  const options = {
    target: undefined,
    withMcp: false,
    dryRun: false,
    help: false,
  };
  for (const arg of argv) {
    if (arg === "--with-mcp") options.withMcp = true;
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg.startsWith("-")) throw new Error(`Unknown option: ${arg}`);
    else if (options.target === undefined) options.target = arg;
    else throw new Error(`Give only one target folder (extra: ${arg})`);
  }
  return options;
}

function listToolkitFiles(relPath) {
  const abs = join(TOOLKIT_ROOT, relPath);
  if (!existsSync(abs)) throw new Error(`Toolkit file is missing: ${relPath}`);
  if (statSync(abs).isFile()) return [relPath];
  return readdirSync(abs, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(TOOLKIT_ROOT, join(entry.parentPath, entry.name)));
}

function readPackageFile(targetAbs) {
  const pkgPath = join(targetAbs, "package.json");
  if (!existsSync(pkgPath)) return { ok: false, reason: "missing" };
  try {
    return { ok: true, pkg: JSON.parse(readFileSync(pkgPath, "utf8")) };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}

function readPackageJson(targetAbs, warnings) {
  const result = readPackageFile(targetAbs);
  if (!result.ok && result.reason === "missing") {
    warnings.push(
      "No package.json: the stop hook runs `npm run typecheck`, `lint` and `test`, so add them.",
    );
    return undefined;
  }
  if (!result.ok) {
    warnings.push(
      "package.json is not valid JSON, so its scripts could not be checked.",
    );
    return undefined;
  }
  return result.pkg;
}

function mcpPackagesAreMissing(targetAbs) {
  const result = readPackageFile(targetAbs);
  if (!result.ok || !result.pkg || typeof result.pkg !== "object") return true;
  const installed = {
    ...result.pkg.dependencies,
    ...result.pkg.devDependencies,
  };
  return MCP_PACKAGES.some((name) => !installed[name]);
}

export function checkTarget(targetAbs, { withMcp = false, differs = [] } = {}) {
  const warnings = [];

  if (!existsSync(join(targetAbs, ".git"))) {
    warnings.push(
      "Not a Git repository: /review and /pr-description compare Git branches.",
    );
  }

  const pkg = readPackageJson(targetAbs, warnings);
  if (pkg) {
    const missing = REQUIRED_SCRIPTS.filter((name) => !pkg.scripts?.[name]);
    if (missing.length > 0) {
      warnings.push(
        `package.json is missing scripts: ${missing.join(", ")}. The stop hook runs them; without them it keeps sending the agent back.`,
      );
    }
    if (pkg.scripts?.test?.includes("no test specified")) {
      warnings.push(
        'The "test" script is npm\'s placeholder, which always fails. Replace it with a real command, e.g. "vitest run --passWithNoTests".',
      );
    }
    const installed = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const tool of ["prettier", "eslint"]) {
      if (!installed[tool]) {
        warnings.push(
          `${tool} is not installed: the format hook runs it after every agent edit (npm i -D ${tool}).`,
        );
      }
    }
    if (withMcp && pkg.type !== "module") {
      warnings.push('The MCP server needs "type": "module" in package.json.');
    }
  }

  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 12)) {
    warnings.push(
      `Node ${process.versions.node} found: the toolkit needs Node 22.12 or newer.`,
    );
  }

  if (differs.includes(".cursor/hooks.json")) {
    warnings.push(
      "Your .cursor/hooks.json differs from the toolkit's, so the toolkit's hooks are NOT wired up. Merge its entries in by hand.",
    );
  }
  if (differs.includes(".cursor/mcp.json")) {
    warnings.push(
      "Your .cursor/mcp.json differs from the toolkit's, so the tasks server is NOT registered. Merge its entry in by hand.",
    );
  }
  return warnings;
}

export function install({ target, withMcp = false, dryRun = false }) {
  if (!target)
    throw new Error("Give a target folder. Run with --help for usage.");
  const targetAbs = resolve(target);
  if (!existsSync(targetAbs) || !statSync(targetAbs).isDirectory()) {
    throw new Error(`Target folder not found: ${targetAbs}`);
  }
  if (targetAbs === TOOLKIT_ROOT) {
    throw new Error(
      "The target is the toolkit itself. Choose another project folder.",
    );
  }

  const files = [...CORE, ...(withMcp ? MCP : [])]
    .flatMap(listToolkitFiles)
    .filter((file) => !TEST_FILE.test(file));

  const added = [];
  const upToDate = [];
  const differs = [];
  const keptOwn = [];
  for (const rel of files) {
    const dest = join(targetAbs, rel);
    if (existsSync(dest)) {
      // Read-only comparison: the existing file is never written to.
      const same = readFileSync(dest).equals(
        readFileSync(join(TOOLKIT_ROOT, rel)),
      );
      (same ? upToDate : differs).push(rel);
      continue;
    }
    if (!dryRun) {
      mkdirSync(dirname(dest), { recursive: true });
      // COPYFILE_EXCL: fail instead of overwriting, even if the file appeared meanwhile
      copyFileSync(join(TOOLKIT_ROOT, rel), dest, constants.COPYFILE_EXCL);
    }
    added.push(rel);
  }

  const agentsPath = join(targetAbs, "AGENTS.md");
  if (existsSync(agentsPath)) {
    // Always the project's own file: never compared with the template.
    keptOwn.push("AGENTS.md");
  } else {
    if (!dryRun) writeFileSync(agentsPath, AGENTS_TEMPLATE, { flag: "wx" });
    added.push("AGENTS.md (template: fill in the TODOs)");
  }

  const warnings = checkTarget(targetAbs, { withMcp, differs });
  return {
    target: targetAbs,
    added,
    upToDate,
    differs,
    keptOwn,
    warnings,
    withMcp,
    dryRun,
  };
}

function printSummary(result) {
  const steps = [
    "Make sure npm run lint, npm run typecheck and npm test already work in this project. The kit's hooks run them.",
    "Fill in the TODOs in AGENTS.md",
    "Quit Cursor fully (Cmd + Q) and reopen this project, so the hooks load",
    "Cursor Settings > Agents > Execution and Approvals > Run Mode > Allowlist",
    "Check the Hooks panel shows 4 hooks",
  ];
  if (result.withMcp) {
    if (mcpPackagesAreMissing(result.target)) {
      steps.push("npm i @modelcontextprotocol/sdk zod && npm i -D tsx");
    }
    steps.push("Check the MCPs tab shows 'tasks' with a green dot");
  }
  const lines = [
    `${result.dryRun ? "[dry run] Would install" : "Installed"} ai-eng-toolkit into ${result.target}`,
    "",
    `Added (${result.added.length}):`,
    ...result.added.map((file) => `  + ${file}`),
    "",
    `Already up to date (${result.upToDate.length}):`,
    ...(result.upToDate.length
      ? result.upToDate.map((file) => `  = ${file}`)
      : ["  (none)"]),
    "",
    `Kept yours (${result.keptOwn.length}):`,
    ...(result.keptOwn.length
      ? result.keptOwn.map(
          (file) => `  = ${file} (your own file, not compared)`,
        )
      : ["  (none)"]),
    "",
    `Kept yours, differs from the toolkit (${result.differs.length}):`,
    ...(result.differs.length
      ? result.differs.map(
          (file) =>
            `  ~ ${file}: compare with ai-eng-toolkit/${file} to update`,
        )
      : ["  (none)"]),
    "",
    `Warnings (${result.warnings.length}):`,
    ...(result.warnings.length
      ? result.warnings.map((w) => `  ! ${w}`)
      : ["  (none)"]),
    "",
    "Next steps:",
    ...steps.map((step, index) => `  ${index + 1}. ${step}`),
  ];
  console.log(lines.join("\n"));
}

function main() {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      console.log(HELP);
      return;
    }
    printSummary(install(options));
  } catch (err) {
    console.error(
      `install failed: ${err instanceof Error ? err.message : String(err)}`,
    );
    process.exitCode = 1;
  }
}

// Run only when called from the command line, not when imported by tests
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
