import { readFileSync } from "node:fs";

// This hook only ever answers "ask", or "{}" (no opinion). It never answers
// "allow": that would pre-approve tools and skip Cursor's own checks.

function ask(userMessage) {
  console.log(JSON.stringify({ permission: "ask", user_message: userMessage }));
  process.exit(0);
}

let input;
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  ask("The safety hook could not read this tool call. Approve?");
}
if (input === null || typeof input !== "object") {
  ask("The safety hook could not read this tool call. Approve?");
}

// Only the `tasks` server's write tools, matched exactly (no substring or payload search)
const WRITE_TOOLS = new Set(["create_todo", "update_todo", "delete_todo"]);
const isWrite =
  input.mcp_server_name === "tasks" && WRITE_TOOLS.has(input.tool_name);

console.log(
  JSON.stringify(
    isWrite
      ? {
          permission: "ask",
          user_message: `The agent wants to run a WRITE tool (${input.tool_name}). Approve?`,
        }
      : {},
  ),
);
