import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname } from "node:path";
import { markerPath } from "./lib/edit-marker.mjs";

// HOOK_TIMEOUT_MS overrides the timeout (used by the tests)
const TIMEOUT_MS = Number(process.env.HOOK_TIMEOUT_MS) || 30_000;
const MAX_BUFFER = 10 * 1024 * 1024;

const input = JSON.parse(readFileSync(0, "utf8"));
const file = input.file_path;
const cwd = input.workspace_roots?.[0] ?? process.cwd();

function run(args) {
  try {
    // --no-install: use the project's own copy, never download a package
    execFileSync("npx", ["--no-install", ...args], {
      cwd,
      stdio: "ignore",
      timeout: TIMEOUT_MS,
      maxBuffer: MAX_BUFFER,
    });
  } catch {
    // Formatting must never block the agent; lint errors are caught later by the stop hook and CI
  }
}

if (file && /\.(ts|js|mjs|json|md)$/.test(file))
  run(["prettier", "--write", file]);
if (file && /\.(ts|mjs|js)$/.test(file)) run(["eslint", "--fix", file]);

// Mark this conversation as "edited code" so the stop hook knows to run checks
const marker = markerPath(input.conversation_id);
if (marker) {
  mkdirSync(dirname(marker), { recursive: true });
  writeFileSync(marker, "");
}

console.log("{}");
