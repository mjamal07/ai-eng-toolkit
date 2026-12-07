import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { ApiClient, Logger } from "./api-client.js";
import type { Config } from "./config.js";
import { TasksApiError } from "./errors.js";
import { getTodoShape, getUserShape, listTodosShape } from "./schemas.js";

export interface TasksServerOptions {
  client: ApiClient;
  config: Config;
  logger?: Logger;
}

export function createTasksServer({ client, config, logger }: TasksServerOptions): McpServer {
  const log: Logger = logger ?? {
    warn: (message) => console.error(message),
    error: (message) => console.error(message),
  };
  const server = new McpServer({ name: "tasks", version: "0.1.0" });

  async function run(action: () => Promise<unknown>): Promise<CallToolResult> {
    try {
      const data = await action();
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    } catch (err: unknown) {
      if (err instanceof TasksApiError) {
        return { isError: true, content: [{ type: "text", text: `${err.code}: ${err.message}` }] };
      }
      // Unknown errors: log details to stderr, but never leak them to the agent
      log.error(`[TasksMcpServer] unexpected error: ${err instanceof Error ? err.message : String(err)}`);
      return {
        isError: true,
        content: [{ type: "text", text: "INTERNAL_ERROR: Something went wrong. Check the server logs." }],
      };
    }
  }

  server.registerTool(
    "list_users",
    {
      title: "List users",
      description: "Read-only. Lists all team members (id, name, username, email).",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => run(() => client.listUsers()),
  );

  server.registerTool(
    "get_user",
    {
      title: "Get user",
      description: "Read-only. Gets one team member by id.",
      inputSchema: getUserShape,
      annotations: { readOnlyHint: true },
    },
    async ({ id }) => run(() => client.getUser(id)),
  );

  server.registerTool(
    "list_todos",
    {
      title: "List todos",
      description:
        "Read-only. Lists todos. Optional filters: userId, completed (true/false). limit 1-50, default 20.",
      inputSchema: listTodosShape,
      annotations: { readOnlyHint: true },
    },
    async ({ userId, completed, limit }) =>
      run(() =>
        client.listTodos({
          limit,
          ...(userId !== undefined && { userId }),
          ...(completed !== undefined && { completed }),
        }),
      ),
  );

  server.registerTool(
    "get_todo",
    {
      title: "Get todo",
      description: "Read-only. Gets one todo by id.",
      inputSchema: getTodoShape,
      annotations: { readOnlyHint: true },
    },
    async ({ id }) => run(() => client.getTodo(id)),
  );

  log.warn(`[TasksMcpServer] write tools are ${config.allowWrites ? "ON" : "OFF"}`);
  return server;
}