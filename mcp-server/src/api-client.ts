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
const MAX_USERS = 50;
const MAX_REPLY_BYTES = 1024 * 1024; // 1 MB

type Method = "GET" | "POST" | "PATCH" | "DELETE";

// A write may have reached the server even though no answer came back
const WRITE_MAY_HAVE_HAPPENED =
  "the write may or may not have happened; check with a read tool before retrying";

// Returned by request() when the server sent no body at all (e.g. 204)
const EMPTY = Symbol("empty reply");

export interface CreatedWithoutBody {
  created: true;
  note: string;
}

export interface UpdatedWithoutBody {
  updated: true;
  id: number;
  note: string;
}

// Built locally. Upstream text never goes into these results.
const NO_BODY_NOTE =
  "The API accepted the write but sent no data back. Use a read tool to see the result.";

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

  function isTimeoutError(err: unknown): boolean {
    return (
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError")
    );
  }

  function isRedirectError(err: unknown): boolean {
    if (!(err instanceof Error)) return false;
    // Node's fetch throws TypeError("fetch failed") whose cause says "unexpected redirect"
    const cause = err.cause instanceof Error ? err.cause.message : "";
    return /redirect/i.test(`${err.message} ${cause}`);
  }

  function redirectError(cause?: unknown): TasksApiError {
    return new TasksApiError("UPSTREAM_ERROR", "redirects are not followed", {
      cause,
    });
  }

  function timeoutError(
    method: Method,
    path: string,
    cause: unknown,
  ): TasksApiError {
    const warning = method === "GET" ? "" : `; ${WRITE_MAY_HAVE_HAPPENED}`;
    return new TasksApiError(
      "UPSTREAM_TIMEOUT",
      `${method} ${path} timed out after ${config.timeoutMs} ms${warning}`,
      { cause },
    );
  }

  function tooLargeError(path: string): TasksApiError {
    return new TasksApiError(
      "INVALID_RESPONSE",
      `${path} reply is larger than 1 MB`,
    );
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
  ): Promise<T | typeof EMPTY> {
    const url = `${baseUrl}${path}`;
    const canRetry = method === "GET"; // never retry writes: it could duplicate them

    for (let attempt = 1; ; attempt++) {
      let response: Response;
      try {
        response = await fetchFn(url, {
          method,
          headers: { "Content-Type": "application/json" },
          // A redirect could send the request (and a write) somewhere else
          redirect: "error",
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(config.timeoutMs),
        });
      } catch (err: unknown) {
        if (isRedirectError(err)) throw redirectError(err);
        if (canRetry && attempt < MAX_ATTEMPTS) {
          await backoff(attempt, null);
          continue;
        }
        if (isTimeoutError(err)) throw timeoutError(method, path, err);
        throw new TasksApiError(
          "UPSTREAM_ERROR",
          `${method} ${path} failed: network error${canRetry ? "" : `; ${WRITE_MAY_HAVE_HAPPENED}`}`,
          { cause: err },
        );
      }

      if (response.status >= 300 && response.status < 400) {
        throw redirectError();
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

      // Refuse a huge reply before reading it, when the server says how big it is
      const declaredBytes = Number(response.headers.get("content-length"));
      if (Number.isFinite(declaredBytes) && declaredBytes > MAX_REPLY_BYTES) {
        throw tooLargeError(path);
      }

      let text: string;
      try {
        text = await response.text();
      } catch (err: unknown) {
        // The timeout also covers reading the body, so it can fire here
        if (isTimeoutError(err)) {
          if (canRetry && attempt < MAX_ATTEMPTS) {
            await backoff(attempt, null);
            continue;
          }
          throw timeoutError(method, path, err);
        }
        throw new TasksApiError(
          "INVALID_RESPONSE",
          `${path} reply could not be read`,
          { cause: err },
        );
      }

      // The header can be missing or wrong, so check what was actually read
      if (Buffer.byteLength(text) > MAX_REPLY_BYTES) {
        throw tooLargeError(path);
      }
      if (text.trim() === "") return EMPTY;

      let json: unknown;
      try {
        json = JSON.parse(text);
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

  /** A read has to return data, so an empty reply is an error. */
  async function read<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    const result = await request("GET", path, schema);
    if (result === EMPTY) {
      throw new TasksApiError("INVALID_RESPONSE", `${path} returned no data`);
    }
    return result;
  }

  return {
    // Never return more than MAX_USERS, whatever the server sends
    listUsers: async (): Promise<User[]> => {
      const users = await read("/users", z.array(UserSchema));
      return users.slice(0, MAX_USERS);
    },

    getUser: (id: number): Promise<User> => read(`/users/${id}`, UserSchema),

    // Slices to `limit` because the server may ignore _limit
    listTodos: async (filter: {
      userId?: number;
      completed?: boolean;
      limit: number;
    }): Promise<Todo[]> => {
      const params = new URLSearchParams({ _limit: String(filter.limit) });
      if (filter.userId !== undefined)
        params.set("userId", String(filter.userId));
      if (filter.completed !== undefined)
        params.set("completed", String(filter.completed));
      const todos = await read(
        `/todos?${params.toString()}`,
        z.array(TodoSchema),
      );
      return todos.slice(0, filter.limit);
    },

    getTodo: (id: number): Promise<Todo> => read(`/todos/${id}`, TodoSchema),

    createTodo: (input: {
      userId: number;
      title: string;
      completed: boolean;
    }): Promise<Todo | CreatedWithoutBody> => {
      assertWritesAllowed();
      return request("POST", "/todos", TodoSchema, input).then((result) =>
        result === EMPTY ? { created: true, note: NO_BODY_NOTE } : result,
      );
    },

    updateTodo: (
      id: number,
      changes: { title?: string | undefined; completed?: boolean | undefined },
    ): Promise<Todo | UpdatedWithoutBody> => {
      assertWritesAllowed();
      return request("PATCH", `/todos/${id}`, TodoSchema, changes).then(
        (result) =>
          result === EMPTY ? { updated: true, id, note: NO_BODY_NOTE } : result,
      );
    },

    deleteTodo: async (id: number): Promise<{ deleted: true; id: number }> => {
      assertWritesAllowed();
      await request("DELETE", `/todos/${id}`, z.object({}).passthrough());
      return { deleted: true, id };
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
