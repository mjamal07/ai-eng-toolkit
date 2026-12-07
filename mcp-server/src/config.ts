import { z } from "zod";
import { TasksApiError } from "./errors.js";

const ConfigSchema = z.object({
  baseUrl: z.url().default("https://jsonplaceholder.typicode.com"),
  timeoutMs: z.coerce.number().int().min(1000).max(30000).default(10000),
  allowWrites: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});

export type Config = z.infer<typeof ConfigSchema>;

/** Reads config from env vars and fails fast if any value is invalid. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = ConfigSchema.safeParse({
    baseUrl: env.TASKS_API_BASE_URL || undefined,
    timeoutMs: env.TASKS_API_TIMEOUT_MS || undefined,
    allowWrites: env.ALLOW_WRITES || undefined,
  });
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    const field = parsed.error.issues[0]?.path.join(".");
    throw new TasksApiError(
      "CONFIG_INVALID",
      `Invalid configuration: ${details}`,
      field ? { field } : {},
    );
  }
  return parsed.data;
}
