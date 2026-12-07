import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const input = JSON.parse(readFileSync(0, "utf8"));
const file = input.file_path;
const cwd = input.workspace_roots?.[0] ?? process.cwd();

function run(cmd, args) {
  try {
    execFileSync(cmd, args, { cwd, stdio: "ignore" });
  } catch {
    // Formatting must never block the agent; lint errors are caught later by the stop hook and CI
  }
}

if (file && /\.(ts|js|mjs|json|md)$/.test(file))
  run("npx", ["prettier", "--write", file]);
if (file && /\.(ts|mjs|js)$/.test(file)) run("npx", ["eslint", "--fix", file]);

// Mark this conversation as "edited code" so the stop hook knows to run checks
const conversationId = String(input.conversation_id ?? "").replace(
  /[^a-zA-Z0-9-]/g,
  "",
);
if (conversationId) {
  const dir = join(tmpdir(), "ai-eng-toolkit");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${conversationId}.edited`), "");
}

console.log("{}");
