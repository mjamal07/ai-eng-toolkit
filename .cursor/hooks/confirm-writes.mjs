import { readFileSync } from "node:fs";

const raw = readFileSync(0, "utf8");
let input;
try {
  input = JSON.parse(raw);
} catch {
  console.log(
    JSON.stringify({
      permission: "ask",
      user_message: "The safety hook could not read this tool call. Approve?",
    }),
  );
  process.exit(0);
}
const toolName = String(input.tool_name ?? input.toolName ?? "");

const WRITE_TOOLS = /(create_todo|update_todo|delete_todo)/;
const isWrite = WRITE_TOOLS.test(toolName) || WRITE_TOOLS.test(raw);

console.log(
  JSON.stringify(
    isWrite
      ? {
          permission: "ask",
          user_message: `The agent wants to run a WRITE tool (${toolName || "tasks write"}). Approve?`,
        }
      : { permission: "allow" },
  ),
);
