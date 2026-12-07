import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "./config.js";
import { TasksApiError } from "./errors.js";

const DEFAULT_BASE_URL = "https://jsonplaceholder.typicode.com";

/** Runs loadConfig and returns the thrown error so tests can check its code. */
function loadError(env: NodeJS.ProcessEnv): TasksApiError {
  try {
    loadConfig(env);
  } catch (error) {
    expect(error).toBeInstanceOf(TasksApiError);
    return error as TasksApiError;
  }
  throw new Error("Expected loadConfig to throw");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("loadConfig defaults and overrides", () => {
  it("returns the defaults when no env vars are set", () => {
    expect(loadConfig({})).toEqual({
      baseUrl: DEFAULT_BASE_URL,
      timeoutMs: 10000,
      allowWrites: false,
    });
  });

  it("uses every env var when all are set", () => {
    const config = loadConfig({
      TASKS_API_BASE_URL: "https://api.example.com",
      TASKS_API_TIMEOUT_MS: "5000",
      ALLOW_WRITES: "true",
    });
    expect(config).toEqual({
      baseUrl: "https://api.example.com",
      timeoutMs: 5000,
      allowWrites: true,
    });
  });

  it("turns ALLOW_WRITES 'true' into the boolean true", () => {
    expect(loadConfig({ ALLOW_WRITES: "true" }).allowWrites).toBe(true);
  });

  it("turns ALLOW_WRITES 'false' into the boolean false", () => {
    expect(loadConfig({ ALLOW_WRITES: "false" }).allowWrites).toBe(false);
  });

  it("turns the timeout string into a number", () => {
    expect(loadConfig({ TASKS_API_TIMEOUT_MS: "2500" }).timeoutMs).toBe(2500);
  });

  it.each(["1000", "30000"])("accepts the timeout bound %s", (value) => {
    expect(loadConfig({ TASKS_API_TIMEOUT_MS: value }).timeoutMs).toBe(
      Number(value),
    );
  });

  it("ignores env vars it does not know about", () => {
    expect(loadConfig({ SOMETHING_ELSE: "x" })).toEqual({
      baseUrl: DEFAULT_BASE_URL,
      timeoutMs: 10000,
      allowWrites: false,
    });
  });

  it("reads process.env when no env object is passed", () => {
    vi.stubEnv("TASKS_API_BASE_URL", "https://from-process.example.com");
    vi.stubEnv("TASKS_API_TIMEOUT_MS", "4000");
    vi.stubEnv("ALLOW_WRITES", "true");
    expect(loadConfig()).toEqual({
      baseUrl: "https://from-process.example.com",
      timeoutMs: 4000,
      allowWrites: true,
    });
  });

  it("does not read process.env when an env object is passed", () => {
    vi.stubEnv("ALLOW_WRITES", "true");
    expect(loadConfig({}).allowWrites).toBe(false);
  });
});

describe("loadConfig blank values", () => {
  it("falls back to the default base URL when it is blank", () => {
    expect(loadConfig({ TASKS_API_BASE_URL: "" }).baseUrl).toBe(
      DEFAULT_BASE_URL,
    );
  });

  it("falls back to the default timeout when it is blank", () => {
    expect(loadConfig({ TASKS_API_TIMEOUT_MS: "" }).timeoutMs).toBe(10000);
  });

  it("falls back to writes disabled when ALLOW_WRITES is blank", () => {
    expect(loadConfig({ ALLOW_WRITES: "" }).allowWrites).toBe(false);
  });

  it("returns every default when all env vars are blank", () => {
    expect(
      loadConfig({
        TASKS_API_BASE_URL: "",
        TASKS_API_TIMEOUT_MS: "",
        ALLOW_WRITES: "",
      }),
    ).toEqual({
      baseUrl: DEFAULT_BASE_URL,
      timeoutMs: 10000,
      allowWrites: false,
    });
  });

  it("still validates the other values when one is blank", () => {
    const error = loadError({
      TASKS_API_BASE_URL: "",
      TASKS_API_TIMEOUT_MS: "5",
    });
    expect(error.code).toBe("CONFIG_INVALID");
    expect(error.field).toBe("timeoutMs");
  });
});

describe("loadConfig invalid values", () => {
  it.each(["not-a-url", "example.com"])(
    "throws CONFIG_INVALID for the base URL %j",
    (value) => {
      expect(loadError({ TASKS_API_BASE_URL: value }).code).toBe(
        "CONFIG_INVALID",
      );
    },
  );

  it.each([
    "http://api.example.com",
    "ftp://api.example.com",
    "ws://api.example.com",
    "file:///etc/passwd",
  ])("throws CONFIG_INVALID for the non-https base URL %j", (value) => {
    const error = loadError({ TASKS_API_BASE_URL: value });
    expect(error.code).toBe("CONFIG_INVALID");
    expect(error.field).toBe("baseUrl");
  });

  it.each([
    "https://user:secret@api.example.com",
    "https://user@api.example.com",
    "https://:secret@api.example.com",
  ])("throws CONFIG_INVALID for a base URL with credentials %j", (value) => {
    const error = loadError({ TASKS_API_BASE_URL: value });
    expect(error.code).toBe("CONFIG_INVALID");
    expect(error.field).toBe("baseUrl");
  });

  it("does not put the password of a rejected base URL in the error message", () => {
    const error = loadError({
      TASKS_API_BASE_URL: "https://user:hunter2@api.example.com",
    });
    expect(error.message).not.toContain("hunter2");
  });

  it("accepts an https base URL with a port and a path", () => {
    expect(
      loadConfig({ TASKS_API_BASE_URL: "https://api.example.com:8443/v1" })
        .baseUrl,
    ).toBe("https://api.example.com:8443/v1");
  });

  it.each(["abc", "999", "30001", "1500.5", "-5", "NaN"])(
    "throws CONFIG_INVALID for the timeout %j",
    (value) => {
      expect(loadError({ TASKS_API_TIMEOUT_MS: value }).code).toBe(
        "CONFIG_INVALID",
      );
    },
  );

  it.each(["yes", "1", "TRUE", "True"])(
    "throws CONFIG_INVALID for ALLOW_WRITES %j",
    (value) => {
      expect(loadError({ ALLOW_WRITES: value }).code).toBe("CONFIG_INVALID");
    },
  );
});

describe("loadConfig failure reporting", () => {
  it("sets field to the invalid field", () => {
    const error = loadError({ TASKS_API_TIMEOUT_MS: "5" });
    expect(error.field).toBe("timeoutMs");
  });

  it.each([
    ["baseUrl", { TASKS_API_BASE_URL: "nope" }],
    ["timeoutMs", { TASKS_API_TIMEOUT_MS: "abc" }],
    ["allowWrites", { ALLOW_WRITES: "maybe" }],
  ])("sets field to %s when only that value is invalid", (field, env) => {
    expect(loadError(env).field).toBe(field);
  });

  it("sets field to the first invalid field when several are invalid", () => {
    const error = loadError({
      TASKS_API_BASE_URL: "nope",
      TASKS_API_TIMEOUT_MS: "5",
      ALLOW_WRITES: "maybe",
    });
    expect(error.code).toBe("CONFIG_INVALID");
    expect(error.field).toBe("baseUrl");
  });

  it("skips valid fields when choosing the field", () => {
    const error = loadError({
      TASKS_API_BASE_URL: "https://api.example.com",
      TASKS_API_TIMEOUT_MS: "5",
      ALLOW_WRITES: "maybe",
    });
    expect(error.field).toBe("timeoutMs");
  });
});
