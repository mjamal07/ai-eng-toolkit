// Entry point for the rca-toolkit MCP server. Built in Step 4.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createApiClient } from "./api-client.js";
import { loadConfig } from "./config.js";
import { createTasksServer } from "./server.js";

try {
  const config = loadConfig();
  const client = createApiClient({ config });
  const server = createTasksServer({ client, config });
  await server.connect(new StdioServerTransport());
  console.error("[TasksMcpServer] ready on stdio");
} catch (err: unknown) {
  console.error(
    `[TasksMcpServer] failed to start: ${err instanceof Error ? err.message : String(err)}`,
  );
  process.exit(1);
}
