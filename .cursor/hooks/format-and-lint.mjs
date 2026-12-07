import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { markerPath } from "./lib/edit-marker.mjs";

// HOOK_TIMEOUT_MS overrides the timeout (used by the tests)
const TIMEOUT_MS = Number(process.env.HOOK_TIMEOUT_MS) || 30_000;
const MAX_BUFFER = 10 * 1024 * 1024;

const input = JSON.parse(readFileSync(0, "utf8"));
const file = input.file_path;
const cwd = input.workspace_roots?.[0] ?? process.cwd();

/**
 * Absolute path with symlinks resolved. The file may not exist yet, so the nearest
 * folder that does is resolved and the rest is added back unchanged.
 */
function realPath(path) {
  const absolute = resolve(path);
  try {
    return realpathSync(absolute);
  } catch {
    const parent = dirname(absolute);
    return parent === absolute
      ? absolute
      : join(realPath(parent), basename(absolute));
  }
}

/** True when the file resolves (through `..` and symlinks) to a place inside `root`. */
function isInside(root, path) {
  const from = relative(realPath(root), realPath(resolve(root, path)));
  return from !== ".." && !from.startsWith(`..${sep}`) && !isAbsolute(from);
}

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

// Only touch files inside the workspace: the agent could name any path on the machine.
// The edit marker below is still written, whatever the path.
const inWorkspace =
  typeof file === "string" && file !== "" && isInside(cwd, file);

if (inWorkspace && /\.(ts|js|mjs|json|md)$/.test(file))
  run(["prettier", "--write", file]);
if (inWorkspace && /\.(ts|mjs|js)$/.test(file)) run(["eslint", "--fix", file]);

// Mark this conversation as "edited code" so the stop hook knows to run checks
const marker = markerPath(input.conversation_id);
if (marker) {
  mkdirSync(dirname(marker), { recursive: true });
  writeFileSync(marker, "");
}

console.log("{}");
