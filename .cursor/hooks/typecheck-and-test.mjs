import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const input = JSON.parse(readFileSync(0, "utf8"));
// Only enforce checks when the agent edited files in this conversation.
// Unknown conversation: run the checks anyway (the safe default).
const conversationId = String(input.conversation_id ?? "").replace(
  /[^a-zA-Z0-9-]/g,
  "",
);
if (
  conversationId &&
  !existsSync(join(tmpdir(), "ai-eng-toolkit", `${conversationId}.edited`))
) {
  console.log("{}");
  process.exit(0);
}
const cwd = input.workspace_roots?.[0] ?? process.cwd();
const loopCount = Number(input.loop_count ?? 0);

const failures = [];
for (const script of ["typecheck", "lint", "test"]) {
  try {
    execFileSync("npm", ["run", script], { cwd, stdio: "pipe" });
  } catch (err) {
    const out = String(err.stdout ?? "") + String(err.stderr ?? "");
    failures.push(`npm run ${script} failed:\n${out.slice(-1500)}`);
  }
}

// Send the agent back to fix failures, but never loop forever
if (failures.length > 0 && loopCount < 3) {
  console.log(
    JSON.stringify({
      followup_message: `Checks failed. Fix these before finishing:\n\n${failures.join("\n\n")}`,
    }),
  );
} else {
  console.log("{}");
}
