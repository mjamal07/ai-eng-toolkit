import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "./api-client.js";
import type { ApiClientOptions } from "./api-client.js";
import type { Config } from "./config.js";
import { TasksApiError } from "./errors.js";

const BASE_URL = "https://api.example.com";

const todo = { id: 1, userId: 2, title: "Buy milk", completed: false };
const user = {
  id: 1,
  name: "Ada Lovelace",
  username: "ada",
};
// What the upstream API sends: it includes an email, which we never pass on
const apiUser = { ...user, email: "ada@example.com" };

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  });
}

function statusResponse(status: number, headers?: HeadersInit): Response {
  return new Response("", { status, ...(headers ? { headers } : {}) });
}

function networkError(): TypeError {
  return new TypeError("fetch failed");
}

function timeoutError(): DOMException {
  return new DOMException("The operation timed out", "TimeoutError");
}

function setup(overrides: Partial<Config> = {}) {
  const fetchFn = vi.fn<typeof fetch>();
  const sleep = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue();
  const logger = { warn: vi.fn(), error: vi.fn() };
  const config: Config = {
    baseUrl: BASE_URL,
    timeoutMs: 5000,
    allowWrites: true,
    ...overrides,
  };
  const options: ApiClientOptions = { config, fetchFn, sleep, logger };
  return { client: createApiClient(options), fetchFn, sleep, logger };
}

/** Returns the URL and init that fetch was called with on a given call. */
function callArgs(fetchFn: ReturnType<typeof setup>["fetchFn"], index = 0) {
  const [url, init] = fetchFn.mock.calls[index] as [string, RequestInit];
  return { url, init };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("reading users", () => {
  it("lists users from /users", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse([user]));

    await expect(client.listUsers()).resolves.toEqual([user]);
    const { url, init } = callArgs(fetchFn);
    expect(url).toBe(`${BASE_URL}/users`);
    expect(init.method).toBe("GET");
  });

  it("gets one user from /users/:id", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse(user));

    await expect(client.getUser(1)).resolves.toEqual(user);
    expect(callArgs(fetchFn).url).toBe(`${BASE_URL}/users/1`);
  });

  it("returns NOT_FOUND when the user does not exist", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(statusResponse(404));

    await expect(client.getUser(999)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("strips unknown keys from the user the API returns", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse({ ...user, phone: "123" }));

    await expect(client.getUser(1)).resolves.toEqual(user);
  });

  it("drops the email from every user in the list", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse([apiUser]));

    const users = await client.listUsers();
    expect(users).toEqual([user]);
    expect(users[0]).not.toHaveProperty("email");
  });

  it("drops the email from a single user", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse(apiUser));

    const result = await client.getUser(1);
    expect(result).toEqual(user);
    expect(result).not.toHaveProperty("email");
  });

  it("returns at most 50 users even when the API sends more", async () => {
    const { client, fetchFn } = setup();
    const many = Array.from({ length: 60 }, (_, i) => ({
      ...apiUser,
      id: i + 1,
    }));
    fetchFn.mockResolvedValueOnce(jsonResponse(many));

    const users = await client.listUsers();
    expect(users).toHaveLength(50);
    expect(users.map((u) => u.id)).toEqual(many.slice(0, 50).map((u) => u.id));
  });

  it("returns all users when there are exactly 50", async () => {
    const { client, fetchFn } = setup();
    const fifty = Array.from({ length: 50 }, (_, i) => ({
      ...user,
      id: i + 1,
    }));
    fetchFn.mockResolvedValueOnce(jsonResponse(fifty));

    await expect(client.listUsers()).resolves.toHaveLength(50);
  });

  it("returns INVALID_RESPONSE when a user is in the wrong shape", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse({ id: 1 }));

    await expect(client.getUser(1)).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("returns INVALID_RESPONSE when the users list is not an array", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse(user));

    await expect(client.listUsers()).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });
});

describe("reading todos", () => {
  it("lists todos with only the limit when there are no filters", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse([todo]));

    await expect(client.listTodos({ limit: 20 })).resolves.toEqual([todo]);
    expect(callArgs(fetchFn).url).toBe(`${BASE_URL}/todos?_limit=20`);
  });

  it("adds userId and completed to the query when they are given", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse([todo]));

    await client.listTodos({ limit: 5, userId: 2, completed: true });
    const { searchParams } = new URL(callArgs(fetchFn).url);
    expect(searchParams.get("_limit")).toBe("5");
    expect(searchParams.get("userId")).toBe("2");
    expect(searchParams.get("completed")).toBe("true");
  });

  it("returns only the first `limit` todos when the API ignores _limit", async () => {
    const { client, fetchFn } = setup();
    const many = Array.from({ length: 30 }, (_, i) => ({ ...todo, id: i + 1 }));
    fetchFn.mockResolvedValueOnce(jsonResponse(many));

    const todos = await client.listTodos({ limit: 5 });
    expect(todos).toHaveLength(5);
    expect(todos.map((t) => t.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it("returns every todo when the API sends fewer than the limit", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse([todo, { ...todo, id: 2 }]));

    await expect(client.listTodos({ limit: 5 })).resolves.toHaveLength(2);
  });

  it("returns all todos when the API sends exactly the limit", async () => {
    const { client, fetchFn } = setup();
    const exact = Array.from({ length: 5 }, (_, i) => ({ ...todo, id: i + 1 }));
    fetchFn.mockResolvedValueOnce(jsonResponse(exact));

    await expect(client.listTodos({ limit: 5 })).resolves.toHaveLength(5);
  });

  it("sends completed=false when the filter is false", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse([]));

    await client.listTodos({ limit: 5, completed: false });
    const { searchParams } = new URL(callArgs(fetchFn).url);
    expect(searchParams.get("completed")).toBe("false");
  });

  it("omits userId and completed when they are not given", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse([]));

    await client.listTodos({ limit: 5 });
    const { searchParams } = new URL(callArgs(fetchFn).url);
    expect(searchParams.has("userId")).toBe(false);
    expect(searchParams.has("completed")).toBe(false);
  });

  it("returns an empty array when there are no todos", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse([]));

    await expect(client.listTodos({ limit: 5 })).resolves.toEqual([]);
  });

  it("gets one todo from /todos/:id", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse(todo));

    await expect(client.getTodo(1)).resolves.toEqual(todo);
    expect(callArgs(fetchFn).url).toBe(`${BASE_URL}/todos/1`);
  });

  it("returns NOT_FOUND when the todo does not exist", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(statusResponse(404));

    await expect(client.getTodo(999)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("returns INVALID_RESPONSE when a todo has the wrong field types", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse({ ...todo, completed: "no" }));

    await expect(client.getTodo(1)).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("returns INVALID_RESPONSE when the todos list contains a bad item", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse([todo, { id: 2 }]));

    await expect(client.listTodos({ limit: 5 })).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });
});

describe("request details", () => {
  it("strips a trailing slash from the base URL", async () => {
    const { client, fetchFn } = setup({ baseUrl: `${BASE_URL}/` });
    fetchFn.mockResolvedValueOnce(jsonResponse([user]));

    await client.listUsers();
    expect(callArgs(fetchFn).url).toBe(`${BASE_URL}/users`);
  });

  it("sends a JSON content type header", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse([user]));

    await client.listUsers();
    expect(callArgs(fetchFn).init.headers).toEqual({
      "Content-Type": "application/json",
    });
  });

  it("sends no body on a GET request", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse([user]));

    await client.listUsers();
    expect(callArgs(fetchFn).init.body).toBeUndefined();
  });

  it("passes an abort signal to fetch", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse([user]));

    await client.listUsers();
    expect(callArgs(fetchFn).init.signal).toBeInstanceOf(AbortSignal);
  });

  it("builds the abort signal from the configured timeout", async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
    const { client, fetchFn } = setup({ timeoutMs: 2345 });
    fetchFn.mockResolvedValueOnce(jsonResponse([user]));

    await client.listUsers();
    expect(timeoutSpy).toHaveBeenCalledWith(2345);
  });
});

describe("creating todos", () => {
  const input = { userId: 2, title: "Buy milk", completed: false };

  it("POSTs the todo as JSON and returns the created todo", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse(todo, { status: 201 }));

    await expect(client.createTodo(input)).resolves.toEqual(todo);
    const { url, init } = callArgs(fetchFn);
    expect(url).toBe(`${BASE_URL}/todos`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual(input);
  });

  it("returns WRITE_DISABLED and does not call fetch when writes are off", async () => {
    const { client, fetchFn } = setup({ allowWrites: false });

    expect(() => client.createTodo(input)).toThrow(TasksApiError);
    expect(() => client.createTodo(input)).toThrowError(
      expect.objectContaining({ code: "WRITE_DISABLED" }),
    );
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("returns INVALID_RESPONSE when the created todo is in the wrong shape", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse({ ok: true }, { status: 201 }));

    await expect(client.createTodo(input)).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });
});

describe("updating todos", () => {
  it("PATCHes only the changes and returns the updated todo", async () => {
    const { client, fetchFn } = setup();
    const updated = { ...todo, completed: true };
    fetchFn.mockResolvedValueOnce(jsonResponse(updated));

    await expect(client.updateTodo(1, { completed: true })).resolves.toEqual(
      updated,
    );
    const { url, init } = callArgs(fetchFn);
    expect(url).toBe(`${BASE_URL}/todos/1`);
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({ completed: true });
  });

  it("returns WRITE_DISABLED and does not call fetch when writes are off", () => {
    const { client, fetchFn } = setup({ allowWrites: false });

    expect(() => client.updateTodo(1, { title: "New" })).toThrowError(
      expect.objectContaining({ code: "WRITE_DISABLED" }),
    );
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("returns NOT_FOUND when the todo does not exist", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(statusResponse(404));

    await expect(client.updateTodo(999, { title: "x" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("deleting todos", () => {
  it("sends DELETE and returns the deleted id", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse({}));

    await expect(client.deleteTodo(7)).resolves.toEqual({
      deleted: true,
      id: 7,
    });
    const { url, init } = callArgs(fetchFn);
    expect(url).toBe(`${BASE_URL}/todos/7`);
    expect(init.method).toBe("DELETE");
  });

  it("accepts a response object with extra fields", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse({ anything: "goes" }));

    await expect(client.deleteTodo(7)).resolves.toEqual({
      deleted: true,
      id: 7,
    });
  });

  it("returns WRITE_DISABLED without calling fetch when writes are off", async () => {
    const { client, fetchFn } = setup({ allowWrites: false });

    await expect(client.deleteTodo(7)).rejects.toMatchObject({
      code: "WRITE_DISABLED",
    });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("returns NOT_FOUND when the todo does not exist", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(statusResponse(404));

    await expect(client.deleteTodo(999)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("returns INVALID_RESPONSE when the body is not an object", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse([]));

    await expect(client.deleteTodo(7)).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });
});

describe("retrying GET requests", () => {
  it("retries after a 500 and returns the next good response", async () => {
    const { client, fetchFn, sleep } = setup();
    fetchFn
      .mockResolvedValueOnce(statusResponse(500))
      .mockResolvedValueOnce(jsonResponse([user]));

    await expect(client.listUsers()).resolves.toEqual([user]);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("retries after a 429", async () => {
    const { client, fetchFn } = setup();
    fetchFn
      .mockResolvedValueOnce(statusResponse(429))
      .mockResolvedValueOnce(jsonResponse([user]));

    await expect(client.listUsers()).resolves.toEqual([user]);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("retries after a network error", async () => {
    const { client, fetchFn } = setup();
    fetchFn
      .mockRejectedValueOnce(networkError())
      .mockResolvedValueOnce(jsonResponse([user]));

    await expect(client.listUsers()).resolves.toEqual([user]);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("retries after a timeout", async () => {
    const { client, fetchFn } = setup();
    fetchFn
      .mockRejectedValueOnce(timeoutError())
      .mockResolvedValueOnce(jsonResponse([user]));

    await expect(client.listUsers()).resolves.toEqual([user]);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("succeeds on the third attempt after two 503 responses", async () => {
    const { client, fetchFn } = setup();
    fetchFn
      .mockResolvedValueOnce(statusResponse(503))
      .mockResolvedValueOnce(statusResponse(503))
      .mockResolvedValueOnce(jsonResponse([user]));

    await expect(client.listUsers()).resolves.toEqual([user]);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it("returns UPSTREAM_ERROR after three 503 responses", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockImplementation(() => Promise.resolve(statusResponse(503)));

    await expect(client.listUsers()).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
    });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it("waits 300 ms then 600 ms between attempts", async () => {
    const { client, fetchFn, sleep } = setup();
    fetchFn
      .mockResolvedValueOnce(statusResponse(503))
      .mockResolvedValueOnce(statusResponse(503))
      .mockResolvedValueOnce(jsonResponse([user]));

    await client.listUsers();
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([300, 600]);
  });

  it("uses the Retry-After header, in seconds, as the delay", async () => {
    const { client, fetchFn, sleep } = setup();
    fetchFn
      .mockResolvedValueOnce(statusResponse(429, { "Retry-After": "2" }))
      .mockResolvedValueOnce(jsonResponse([user]));

    await client.listUsers();
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it("caps the Retry-After delay at 3000 ms", async () => {
    const { client, fetchFn, sleep } = setup();
    fetchFn
      .mockResolvedValueOnce(statusResponse(429, { "Retry-After": "120" }))
      .mockResolvedValueOnce(jsonResponse([user]));

    await client.listUsers();
    expect(sleep).toHaveBeenCalledWith(3000);
  });

  it("allows a Retry-After of 0", async () => {
    const { client, fetchFn, sleep } = setup();
    fetchFn
      .mockResolvedValueOnce(statusResponse(429, { "Retry-After": "0" }))
      .mockResolvedValueOnce(jsonResponse([user]));

    await client.listUsers();
    expect(sleep).toHaveBeenCalledWith(0);
  });

  it.each(["soon", "-1", "Wed, 21 Oct 2026 07:28:00 GMT"])(
    "falls back to the exponential delay for the Retry-After value %j",
    async (value) => {
      const { client, fetchFn, sleep } = setup();
      fetchFn
        .mockResolvedValueOnce(statusResponse(429, { "Retry-After": value }))
        .mockResolvedValueOnce(jsonResponse([user]));

      await client.listUsers();
      expect(sleep).toHaveBeenCalledWith(300);
    },
  );

  it("warns through the logger before each retry", async () => {
    const { client, fetchFn, logger } = setup();
    fetchFn
      .mockResolvedValueOnce(statusResponse(500))
      .mockResolvedValueOnce(statusResponse(500))
      .mockResolvedValueOnce(jsonResponse([user]));

    await client.listUsers();
    expect(logger.warn).toHaveBeenCalledTimes(2);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("returns UPSTREAM_ERROR after 3 failed attempts on 500", async () => {
    const { client, fetchFn, sleep } = setup();
    fetchFn.mockImplementation(() => Promise.resolve(statusResponse(500)));

    await expect(client.listUsers()).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
    });
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("returns UPSTREAM_ERROR after 3 failed attempts on 429", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockImplementation(() => Promise.resolve(statusResponse(429)));

    await expect(client.listUsers()).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
    });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it("returns UPSTREAM_ERROR after 3 network errors and keeps the cause", async () => {
    const { client, fetchFn } = setup();
    const cause = networkError();
    fetchFn.mockRejectedValue(cause);

    await expect(client.listUsers()).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
      cause,
    });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it("returns UPSTREAM_TIMEOUT after 3 timeouts", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockRejectedValue(timeoutError());

    await expect(client.listUsers()).rejects.toMatchObject({
      code: "UPSTREAM_TIMEOUT",
    });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it("returns UPSTREAM_TIMEOUT for an AbortError", async () => {
    const { client, fetchFn } = setup();
    const abort = new DOMException("aborted", "AbortError");
    fetchFn.mockRejectedValue(abort);

    await expect(client.listUsers()).rejects.toMatchObject({
      code: "UPSTREAM_TIMEOUT",
      cause: abort,
    });
  });

  it("returns UPSTREAM_ERROR when fetch rejects with something that is not an Error", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockRejectedValue("boom");

    await expect(client.listUsers()).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
    });
  });

  it("returns UPSTREAM_ERROR when the last attempt fails differently from the first", async () => {
    const { client, fetchFn } = setup();
    fetchFn
      .mockResolvedValueOnce(statusResponse(500))
      .mockRejectedValueOnce(timeoutError())
      .mockRejectedValueOnce(networkError());

    await expect(client.listUsers()).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
    });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });
});

/** A 200 response whose body read fails, as when the timeout fires mid-body. */
function bodyFailure(error: Error): Response {
  const response = jsonResponse([]);
  vi.spyOn(response, "json").mockRejectedValue(error);
  return response;
}

describe("timeouts while reading the response body", () => {
  it.each([
    ["TimeoutError", () => timeoutError()],
    ["AbortError", () => new DOMException("aborted", "AbortError")],
  ])(
    "returns UPSTREAM_TIMEOUT when reading the body fails with %s",
    async (_name, makeError) => {
      const { client, fetchFn } = setup();
      const cause = makeError();
      fetchFn.mockImplementation(() => Promise.resolve(bodyFailure(cause)));

      await expect(client.listUsers()).rejects.toMatchObject({
        code: "UPSTREAM_TIMEOUT",
        cause,
      });
    },
  );

  it("retries a GET after the body read times out and returns the next good response", async () => {
    const { client, fetchFn, sleep } = setup();
    fetchFn
      .mockResolvedValueOnce(bodyFailure(timeoutError()))
      .mockResolvedValueOnce(jsonResponse([user]));

    await expect(client.listUsers()).resolves.toEqual([user]);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("gives up after 3 attempts when the body read keeps timing out", async () => {
    const { client, fetchFn, sleep } = setup();
    fetchFn.mockImplementation(() =>
      Promise.resolve(bodyFailure(timeoutError())),
    );

    await expect(client.getUser(1)).rejects.toMatchObject({
      code: "UPSTREAM_TIMEOUT",
    });
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([300, 600]);
  });

  it("does not retry a POST when the body read times out", async () => {
    const { client, fetchFn, sleep } = setup();
    fetchFn.mockImplementation(() =>
      Promise.resolve(bodyFailure(timeoutError())),
    );

    await expect(
      client.createTodo({ userId: 1, title: "x", completed: false }),
    ).rejects.toMatchObject({ code: "UPSTREAM_TIMEOUT" });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("does not retry a DELETE when the body read times out", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockImplementation(() =>
      Promise.resolve(bodyFailure(timeoutError())),
    );

    await expect(client.deleteTodo(1)).rejects.toMatchObject({
      code: "UPSTREAM_TIMEOUT",
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("still returns INVALID_RESPONSE, without retrying, when the body read fails for another reason", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockImplementation(() =>
      Promise.resolve(bodyFailure(new SyntaxError("Unexpected token"))),
    );

    await expect(client.listUsers()).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe("requests that are not retried", () => {
  it("does not retry a 404", async () => {
    const { client, fetchFn, sleep } = setup();
    fetchFn.mockResolvedValue(statusResponse(404));

    await expect(client.getUser(1)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it.each([400, 401, 403, 422])(
    "returns UPSTREAM_ERROR without retrying for status %d",
    async (status) => {
      const { client, fetchFn, sleep } = setup();
      fetchFn.mockImplementation(() => Promise.resolve(statusResponse(status)));

      await expect(client.listUsers()).rejects.toMatchObject({
        code: "UPSTREAM_ERROR",
      });
      expect(fetchFn).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      "POST",
      (c: ReturnType<typeof setup>["client"]) =>
        c.createTodo({ userId: 1, title: "x", completed: false }),
    ],
    [
      "PATCH",
      (c: ReturnType<typeof setup>["client"]) =>
        c.updateTodo(1, { title: "x" }),
    ],
    ["DELETE", (c: ReturnType<typeof setup>["client"]) => c.deleteTodo(1)],
  ])("does not retry a %s after a 500", async (_method, call) => {
    const { client, fetchFn, sleep } = setup();
    fetchFn.mockImplementation(() => Promise.resolve(statusResponse(500)));

    await expect(call(client)).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("fails a POST immediately on a 503 with no retry", async () => {
    const { client, fetchFn, sleep } = setup();
    fetchFn.mockImplementation(() => Promise.resolve(statusResponse(503)));

    await expect(
      client.createTodo({ userId: 1, title: "x", completed: false }),
    ).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("does not retry a POST after a 429", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockImplementation(() => Promise.resolve(statusResponse(429)));

    await expect(
      client.createTodo({ userId: 1, title: "x", completed: false }),
    ).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("does not retry a POST after a network error", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockRejectedValue(networkError());

    await expect(
      client.createTodo({ userId: 1, title: "x", completed: false }),
    ).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("does not retry a PATCH after a timeout", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockRejectedValue(timeoutError());

    await expect(client.updateTodo(1, { title: "x" })).rejects.toMatchObject({
      code: "UPSTREAM_TIMEOUT",
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe("bad responses", () => {
  it("returns INVALID_RESPONSE when the body is not JSON and keeps the cause", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(
      new Response("<html>oops</html>", { status: 200 }),
    );

    const error = await client.getUser(1).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TasksApiError);
    expect(error).toMatchObject({ code: "INVALID_RESPONSE" });
    expect((error as TasksApiError).cause).toBeInstanceOf(Error);
  });

  it("returns INVALID_RESPONSE when the body is empty", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(new Response("", { status: 200 }));

    await expect(client.getUser(1)).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("returns INVALID_RESPONSE when the body is JSON null", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse(null));

    await expect(client.getUser(1)).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("keeps the validation error as the cause of INVALID_RESPONSE", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(jsonResponse({ id: 1 }));

    const error = await client.getUser(1).catch((e: unknown) => e);
    expect((error as TasksApiError).cause).toMatchObject({
      name: "ZodError",
    });
  });

  it("does not retry an invalid response", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValue(jsonResponse({ id: 1 }));

    await expect(client.getUser(1)).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("returns an error that is a TasksApiError", async () => {
    const { client, fetchFn } = setup();
    fetchFn.mockResolvedValueOnce(statusResponse(404));

    await expect(client.getUser(1)).rejects.toBeInstanceOf(TasksApiError);
  });
});

describe("default options", () => {
  it("uses the global fetch when fetchFn is not given", async () => {
    const globalFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse([user]));
    vi.stubGlobal("fetch", globalFetch);
    const client = createApiClient({
      config: { baseUrl: BASE_URL, timeoutMs: 5000, allowWrites: false },
    });

    await expect(client.listUsers()).resolves.toEqual([user]);
    expect(globalFetch).toHaveBeenCalledTimes(1);
  });

  it("logs retry warnings to stderr when no logger is given", async () => {
    const stderr = vi.spyOn(console, "error").mockImplementation(() => {});
    const stdout = vi.spyOn(console, "log").mockImplementation(() => {});
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(statusResponse(500))
      .mockResolvedValueOnce(jsonResponse([user]));
    const client = createApiClient({
      config: { baseUrl: BASE_URL, timeoutMs: 5000, allowWrites: false },
      fetchFn,
      sleep: vi.fn().mockResolvedValue(undefined),
    });

    await client.listUsers();
    expect(stderr).toHaveBeenCalledTimes(1);
    expect(stdout).not.toHaveBeenCalled();
  });

  it("waits with a real timer when no sleep is given", async () => {
    vi.useFakeTimers();
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(statusResponse(500))
      .mockResolvedValueOnce(jsonResponse([user]));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const client = createApiClient({
      config: { baseUrl: BASE_URL, timeoutMs: 5000, allowWrites: false },
      fetchFn,
    });

    const pending = client.listUsers();
    await vi.advanceTimersByTimeAsync(299);
    expect(fetchFn).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toEqual([user]);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
