import { readFileSync } from "node:fs";

let input;
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  console.log(
    JSON.stringify({
      permission: "deny",
      user_message: "Blocked: the safety hook could not read this command",
      agent_message:
        "The safety hook could not read this command, so it was blocked. Ask the user to run it.",
    }),
  );
  process.exit(0);
}
const command = String(input.command ?? "");

const DENY = [
  { pattern: /\brm\s+-\w*(rf|fr)\w*\b/i, reason: "recursive force delete" },
  {
    pattern: /\bgit\s+push\b.*(--force|-f\b)/,
    reason: "force push rewrites shared history",
  },
  {
    pattern: /\bgit\s+reset\s+--hard\b/,
    reason: "hard reset throws away work",
  },
  { pattern: /\bdrop\s+(table|database)\b/i, reason: "drops data" },
  {
    pattern: /\b(curl|wget)\b[^|]*\|\s*(sh|bash)\b/,
    reason: "runs a downloaded script",
  },
];
const ASK = [/\bgit\s+push\b/, /\bnpm\s+publish\b/];

const denied = DENY.find((rule) => rule.pattern.test(command));
let output = { permission: "allow" };

if (denied) {
  output = {
    permission: "deny",
    user_message: `Blocked: ${denied.reason}`,
    agent_message: `Do NOT try another command to do the same thing. Stop and ask the user to run it themselves if it's really needed.`,
  };
} else if (ASK.some((pattern) => pattern.test(command))) {
  output = {
    permission: "ask",
    user_message:
      "This command changes something outside your machine. Approve?",
  };
}

console.log(JSON.stringify(output));
