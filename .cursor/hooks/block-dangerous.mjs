import { readFileSync } from "node:fs";

// This hook only ever answers "deny" or "ask", or "{}" (no opinion). It never
// answers "allow": that would pre-approve commands and skip Cursor's own checks.

function deny(userMessage, agentMessage) {
  console.log(
    JSON.stringify({
      permission: "deny",
      user_message: userMessage,
      agent_message: agentMessage,
    }),
  );
  process.exit(0);
}

const UNREADABLE = [
  "Blocked: the safety hook could not read this command",
  "The safety hook could not read this command, so it was blocked. Ask the user to run it.",
];

let input;
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  deny(...UNREADABLE);
}
if (input === null || typeof input !== "object") deny(...UNREADABLE);

const command = String(input.command ?? "");

// Quotes and backslashes are dropped from every word, so `"rm"`, `'rm'` and `\rm`
// read as `rm`, and `bash -c "rm -rf x"` reads like a plain `rm -rf x`.
const unquote = (word) => word.replace(/['"\\]/g, "");

// Simple commands: split on separators, then on whitespace. This is a best-effort
// reading of the command, not a shell parser (variables and quoted spaces are not
// understood). Text inside `bash -c "..."` is split the same way, so it is seen too.
const simpleCommands = command
  .split(/[;&|\n()`]+/)
  .map((part) => part.trim().split(/\s+/).map(unquote).filter(Boolean))
  .filter((tokens) => tokens.length > 0);

/** The last part of a path, so `/bin/rm` reads as `rm`. */
const baseName = (word) => word.slice(word.lastIndexOf("/") + 1);

/** Arguments after the first `name` word of every simple command that has one. */
function argsOf(name) {
  return simpleCommands.flatMap((tokens) => {
    const at = tokens.findIndex((word) => baseName(word) === name);
    return at === -1 ? [] : [tokens.slice(at + 1)];
  });
}

/** True when a short-flag cluster such as `-rf` contains the letter. */
const hasShort = (args, letter) =>
  args.some((arg) => /^-[a-zA-Z]+$/.test(arg) && arg.includes(letter));

// git options that take their value as the next word (`git -C . push`)
const GIT_OPTIONS_WITH_VALUE = new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--super-prefix",
  "--config-env",
  "--attr-source",
]);

/** Every git call as { sub, args }, skipping options placed before the subcommand. */
function gitCalls() {
  return argsOf("git").map((tokens) => {
    let at = 0;
    while (at < tokens.length && tokens[at].startsWith("-")) {
      at += GIT_OPTIONS_WITH_VALUE.has(tokens[at]) ? 2 : 1;
    }
    return { sub: tokens[at], args: tokens.slice(at + 1) };
  });
}

const gitArgs = (sub) =>
  gitCalls()
    .filter((call) => call.sub === sub)
    .map((call) => call.args);

const isForce = (args) =>
  args.some((arg) => arg.startsWith("--force")) || hasShort(args, "f");

// --force-with-lease (and its companion --force-if-includes) refuses to overwrite
// work it has not seen, so it is not a plain force. A plain force next to it still is.
const SAFE_FORCE_OPTIONS = ["--force-with-lease", "--force-if-includes"];
const isForcePush = (args) =>
  args.some(
    (arg) =>
      arg.startsWith("--force") &&
      !SAFE_FORCE_OPTIONS.some((safe) => arg.startsWith(safe)),
  ) || hasShort(args, "f");

/** `git clean -n` / `--dry-run` only lists what it would delete, even next to -f. */
const isDryRun = (args) => args.includes("--dry-run") || hasShort(args, "n");

const DENY = [
  {
    reason: "recursive force delete",
    matches: () =>
      argsOf("rm").some((args) => {
        const flags = args.slice(
          0,
          args.includes("--") ? args.indexOf("--") : undefined,
        );
        const recursive =
          flags.includes("--recursive") ||
          hasShort(flags, "r") ||
          hasShort(flags, "R");
        const force = flags.includes("--force") || hasShort(flags, "f");
        return recursive && force;
      }),
  },
  {
    reason: "force push rewrites shared history",
    matches: () => gitArgs("push").some(isForcePush),
  },
  {
    reason: "hard reset throws away work",
    matches: () => gitArgs("reset").some((args) => args.includes("--hard")),
  },
  {
    reason: "git clean -f with -d or -x deletes untracked files",
    matches: () =>
      gitArgs("clean").some(
        (args) =>
          !isDryRun(args) &&
          isForce(args) &&
          (hasShort(args, "d") || hasShort(args, "x")),
      ),
  },
  {
    reason: "drops data",
    matches: () => /\bdrop\s+(table|database)\b/i.test(command),
  },
  {
    reason: "runs a downloaded script",
    matches: () =>
      /\b(curl|wget)\b[^|]*\|\s*(?:sudo(?:\s+-\S+)*\s+)?(?:sh|bash)\b/.test(
        command,
      ) || /\b(?:sh|bash)\s+<\(\s*(?:curl|wget)\b/.test(command),
  },
];

const hasLong = (args, option) => args.includes(option);

/** `git restore --staged .` only unstages, so it loses nothing. */
const onlyUnstages = (args) =>
  (hasLong(args, "--staged") || hasShort(args, "S")) &&
  !hasLong(args, "--worktree") &&
  !hasShort(args, "W");

// These can lose work or files, but not in a way that is always a mistake, so they
// ask instead of deny. The first rule that matches decides the message.
const ASK = [
  {
    message: "This command changes something outside your machine. Approve?",
    matches: () =>
      gitArgs("push").length > 0 || /\bnpm\s+publish\b/.test(command),
  },
  {
    message:
      "This command throws away local changes that are not committed. Approve?",
    matches: () =>
      gitArgs("checkout").some((args) => args.includes(".")) ||
      gitArgs("restore").some(
        (args) => args.includes(".") && !onlyUnstages(args),
      ),
  },
  {
    message:
      "This command force-deletes a branch, which can lose commits that are not merged. Approve?",
    matches: () =>
      gitArgs("branch").some(
        (args) =>
          hasShort(args, "D") ||
          ((hasLong(args, "--delete") || hasShort(args, "d")) &&
            (hasLong(args, "--force") || hasShort(args, "f"))),
      ),
  },
  {
    message: "This command will delete the files it finds. Approve?",
    matches: () => argsOf("find").some((args) => args.includes("-delete")),
  },
];

const denied = DENY.find((rule) => rule.matches());
let output = {};

if (denied) {
  output = {
    permission: "deny",
    user_message: `Blocked: ${denied.reason}`,
    agent_message: `Do NOT try another command to do the same thing. Stop and ask the user to run it themselves if it's really needed.`,
  };
} else {
  const asked = ASK.find((rule) => rule.matches());
  if (asked) output = { permission: "ask", user_message: asked.message };
}

console.log(JSON.stringify(output));
