import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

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

console.log("{}");
