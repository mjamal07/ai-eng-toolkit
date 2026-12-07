import { existsSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { markerPath } from "./lib/edit-marker.mjs";

// HOOK_TIMEOUT_MS overrides the per-script timeout (used by the tests)
const TIMEOUT_MS = Number(process.env.HOOK_TIMEOUT_MS) || 120_000;
const MAX_BUFFER = 10 * 1024 * 1024;
// loop_count counts the follow-ups already sent in this run: 0 and 1 ask for a fix,
// 2 is the last retry and tells the agent to report instead.
const LAST_RETRY = 2;

const input = JSON.parse(readFileSync(0, "utf8"));

// A stopped or failed run is not "finished work": don't check or nag it.
if (input.status != null && input.status !== "completed") {
  console.log("{}");
  process.exit(0);
}

// Only enforce checks when the agent edited files in this conversation.
// Unknown conversation: run the checks anyway (the safe default).
const marker = markerPath(input.conversation_id);
if (marker && !existsSync(marker)) {
  console.log("{}");
  process.exit(0);
}
const cwd = input.workspace_roots?.[0] ?? process.cwd();
const loopCount = Number(input.loop_count ?? 0);

const failures = [];
for (const script of ["typecheck", "lint", "test"]) {
  try {
    execFileSync("npm", ["run", script], {
      cwd,
      stdio: "pipe",
      timeout: TIMEOUT_MS,
      maxBuffer: MAX_BUFFER,
    });
  } catch (err) {
    const out = String(err.stdout ?? "") + String(err.stderr ?? "");
    const timedOut =
      err.code === "ETIMEDOUT" ? `timed out after ${TIMEOUT_MS / 1000}s\n` : "";
    failures.push({
      script,
      text: `npm run ${script} failed:\n${timedOut}${out.slice(-1500)}`,
    });
  }
}

if (failures.length === 0) {
  // All green: the next turn only checks again if the agent edits more files
  if (marker) rmSync(marker, { force: true });
  console.log("{}");
} else if (loopCount < LAST_RETRY) {
  console.log(
    JSON.stringify({
      followup_message: `Checks failed. Fix these before finishing:\n\n${failures.map((f) => f.text).join("\n\n")}`,
    }),
  );
} else if (loopCount === LAST_RETRY) {
  const names = failures.map((f) => `npm run ${f.script}`).join(", ");
  console.log(
    JSON.stringify({
      followup_message: `Checks are still failing after several attempts: ${names}. Stop fixing. Do not make more changes. Tell the user clearly that these checks are failing (${names}) and what the errors say, so they can decide what to do.`,
    }),
  );
} else {
  console.log("{}");
}
