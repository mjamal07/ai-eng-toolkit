import { z } from "zod";
import type { Config } from "./config.js";
import { TasksApiError } from "./errors.js";
import { TodoSchema, UserSchema } from "./schemas.js";
import type { Todo, User } from "./schemas.js";

export interface Logger {
  warn(message: string): void;
  error(message: string): void;
}

export interface ApiClientOptions {
  config: Config;
  fetchFn?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  logger?: Logger;
}

const MAX_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 300;
const MAX_BACKOFF_MS = 3000;

type Method = "GET" | "POST" | "PATCH" | "DELETE";

// MCP stdio servers must never write to stdout, so all logs go to stderr
const stderrLogger: Logger = {
  warn: (message) => console.error(message),
  error: (message) => console.error(message),
};

export function createApiClient(options: ApiClientOptions) {
  const { config } = options;
  const fetchFn = options.fetchFn ?? fetch;
  const sleep =
    options.sleep ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const logger = options.logger ?? stderrLogger;
  const baseUrl = config.baseUrl.replace(/\/$/, "");

  function assertWritesAllowed(): void {
    if (!config.allowWrites) {
      throw new TasksApiError(
        "WRITE_DISABLED",
        "Write actions are turned off. Set ALLOW_WRITES=true to enable them.",
      );
    }
  }

  async function backoff(
    attempt: number,
    retryAfter: string | null,
  ): Promise<void> {
    const retryAfterMs = retryAfter === null ? NaN : Number(retryAfter) * 1000;
    const delay =
      Number.isFinite(retryAfterMs) && retryAfterMs >= 0
        ? Math.min(retryAfterMs, MAX_BACKOFF_MS)
        : Math.min(BASE_BACKOFF_MS * 2 ** (attempt - 1), MAX_BACKOFF_MS);
    logger.warn(
      `[TasksApiClient] retrying in ${delay} ms (attempt ${attempt + 1})`,
    );
    await sleep(delay);
  }

  async function request<T>(
    method: Method,
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
  ): Promise<T> {
    const url = `${baseUrl}${path}`;
    const canRetry = method === "GET"; // never retry writes: it could duplicate them

    for (let attempt = 1; ; attempt++) {
      let response: Response;
      try {
        response = await fetchFn(url, {
          method,
          headers: { "Content-Type": "application/json" },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(config.timeoutMs),
        });
      } catch (err: unknown) {
        if (canRetry && attempt < MAX_ATTEMPTS) {
          await backoff(attempt, null);
          continue;
        }
        const isTimeout =
          err instanceof Error &&
          (err.name === "TimeoutError" || err.name === "AbortError");
        throw new TasksApiError(
          isTimeout ? "UPSTREAM_TIMEOUT" : "UPSTREAM_ERROR",
          isTimeout
            ? `${method} ${path} timed out after ${config.timeoutMs} ms`
            : `${method} ${path} failed: network error`,
          { cause: err },
        );
      }

      if (response.status === 404) {
        throw new TasksApiError("NOT_FOUND", `${path} was not found`);
      }
      if (response.status === 429 || response.status >= 500) {
        if (canRetry && attempt < MAX_ATTEMPTS) {
          await backoff(attempt, response.headers.get("retry-after"));
          continue;
        }
        throw new TasksApiError(
          "UPSTREAM_ERROR",
          `${method} ${path} failed with status ${response.status}`,
        );
      }
      if (!response.ok) {
        throw new TasksApiError(
          "UPSTREAM_ERROR",
          `${method} ${path} failed with status ${response.status}`,
        );
      }

      let json: unknown;
      try {
        json = await response.json();
      } catch (err: unknown) {
        throw new TasksApiError(
          "INVALID_RESPONSE",
          `${path} did not return JSON`,
          { cause: err },
        );
      }
      const parsed = schema.safeParse(json);
      if (!parsed.success) {
        throw new TasksApiError(
          "INVALID_RESPONSE",
          `${path} returned data in an unexpected shape`,
          { cause: parsed.error },
        );
      }
      return parsed.data;
    }
  }

  return {
    listUsers: (): Promise<User[]> =>
      request("GET", "/users", z.array(UserSchema)),

    getUser: (id: number): Promise<User> =>
      request("GET", `/users/${id}`, UserSchema),

    listTodos: (filter: {
      userId?: number;
      completed?: boolean;
      limit: number;
    }): Promise<Todo[]> => {
      const params = new URLSearchParams({ _limit: String(filter.limit) });
      if (filter.userId !== undefined)
        params.set("userId", String(filter.userId));
      if (filter.completed !== undefined)
        params.set("completed", String(filter.completed));
      return request("GET", `/todos?${params.toString()}`, z.array(TodoSchema));
    },

    getTodo: (id: number): Promise<Todo> =>
      request("GET", `/todos/${id}`, TodoSchema),

    createTodo: (input: {
      userId: number;
      title: string;
      completed: boolean;
    }): Promise<Todo> => {
      assertWritesAllowed();
      return request("POST", "/todos", TodoSchema, input);
    },

    updateTodo: (
      id: number,
      changes: { title?: string | undefined; completed?: boolean | undefined },
    ): Promise<Todo> => {
      assertWritesAllowed();
      return request("PATCH", `/todos/${id}`, TodoSchema, changes);
    },

    deleteTodo: async (id: number): Promise<{ deleted: true; id: number }> => {
      assertWritesAllowed();
      await request("DELETE", `/todos/${id}`, z.object({}).passthrough());
      return { deleted: true, id };
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
