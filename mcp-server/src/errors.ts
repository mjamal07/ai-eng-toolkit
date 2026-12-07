export type TasksErrorCode =
  | "CONFIG_INVALID"
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "WRITE_DISABLED"
  | "UPSTREAM_TIMEOUT"
  | "UPSTREAM_ERROR"
  | "INVALID_RESPONSE";

/**
 * Error thrown by the tasks MCP server.
 * Suggested HTTP mapping for callers: INVALID_INPUT → 400, WRITE_DISABLED → 403,
 * NOT_FOUND → 404, UPSTREAM_TIMEOUT → 504, UPSTREAM_ERROR / INVALID_RESPONSE → 502,
 * CONFIG_INVALID → 500.
 */
export class TasksApiError extends Error {
  readonly code: TasksErrorCode;
  readonly field: string | undefined;

  constructor(
    code: TasksErrorCode,
    message: string,
    options: { field?: string; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "TasksApiError";
    this.code = code;
    this.field = options.field;
  }
}
