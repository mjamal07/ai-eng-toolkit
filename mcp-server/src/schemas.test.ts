import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  CreateTodoInput,
  DeleteTodoInput,
  IdSchema,
  ListTodosInput,
  TodoSchema,
  UpdateTodoInput,
  UserSchema,
  getTodoShape,
  getUserShape,
} from "./schemas.js";

/** Returns the zod issue codes (and paths) so tests don't depend on message text. */
function issuesOf(result: { success: boolean; error?: z.ZodError }) {
  return (result.error?.issues ?? []).map((issue) => ({
    code: issue.code,
    path: issue.path.join("."),
  }));
}

describe("IdSchema", () => {
  it.each([1, 42, 100000])("accepts %d", (id) => {
    expect(IdSchema.safeParse(id).success).toBe(true);
  });

  it("rejects 0 as too small", () => {
    const result = IdSchema.safeParse(0);
    expect(issuesOf(result)).toEqual([{ code: "too_small", path: "" }]);
  });

  it("rejects 100001 as too big", () => {
    const result = IdSchema.safeParse(100001);
    expect(issuesOf(result)).toEqual([{ code: "too_big", path: "" }]);
  });

  it("rejects a negative number", () => {
    expect(IdSchema.safeParse(-5).success).toBe(false);
  });

  it("rejects a non-integer number", () => {
    expect(IdSchema.safeParse(1.5).success).toBe(false);
  });

  it.each([["1"], [null], [undefined], [NaN], [{}]])(
    "rejects the non-number value %o",
    (value) => {
      expect(IdSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe("getUserShape and getTodoShape", () => {
  it("accept a valid id", () => {
    expect(z.object(getUserShape).parse({ id: 3 })).toEqual({ id: 3 });
    expect(z.object(getTodoShape).parse({ id: 3 })).toEqual({ id: 3 });
  });

  it("reject a missing id", () => {
    expect(z.object(getUserShape).safeParse({}).success).toBe(false);
    expect(z.object(getTodoShape).safeParse({}).success).toBe(false);
  });
});

describe("ListTodosInput", () => {
  it("defaults limit to 20 when no input is given", () => {
    expect(ListTodosInput.parse({})).toEqual({ limit: 20 });
  });

  it("accepts userId, completed and limit together", () => {
    const input = { userId: 2, completed: true, limit: 50 };
    expect(ListTodosInput.parse(input)).toEqual(input);
  });

  it("accepts the lowest limit of 1", () => {
    expect(ListTodosInput.parse({ limit: 1 }).limit).toBe(1);
  });

  it("rejects a limit of 0", () => {
    const result = ListTodosInput.safeParse({ limit: 0 });
    expect(issuesOf(result)).toEqual([{ code: "too_small", path: "limit" }]);
  });

  it("rejects a limit above 50", () => {
    const result = ListTodosInput.safeParse({ limit: 51 });
    expect(issuesOf(result)).toEqual([{ code: "too_big", path: "limit" }]);
  });

  it("rejects a non-integer limit", () => {
    expect(ListTodosInput.safeParse({ limit: 2.5 }).success).toBe(false);
  });

  it("rejects a non-boolean completed", () => {
    const result = ListTodosInput.safeParse({ completed: "yes" });
    expect(issuesOf(result)).toEqual([
      { code: "invalid_type", path: "completed" },
    ]);
  });

  it("rejects an invalid userId", () => {
    const result = ListTodosInput.safeParse({ userId: 0 });
    expect(issuesOf(result)).toEqual([{ code: "too_small", path: "userId" }]);
  });
});

describe("CreateTodoInput", () => {
  it("accepts a valid todo", () => {
    expect(
      CreateTodoInput.parse({ userId: 1, title: "Buy milk", completed: true }),
    ).toEqual({ userId: 1, title: "Buy milk", completed: true });
  });

  it("defaults completed to false", () => {
    expect(CreateTodoInput.parse({ userId: 1, title: "Buy milk" })).toEqual({
      userId: 1,
      title: "Buy milk",
      completed: false,
    });
  });

  it("trims whitespace around the title", () => {
    expect(
      CreateTodoInput.parse({ userId: 1, title: "  Buy milk  " }).title,
    ).toBe("Buy milk");
  });

  it("accepts a title of exactly 200 characters", () => {
    const title = "a".repeat(200);
    expect(CreateTodoInput.parse({ userId: 1, title }).title).toBe(title);
  });

  it("rejects an empty title", () => {
    const result = CreateTodoInput.safeParse({ userId: 1, title: "" });
    expect(issuesOf(result)).toEqual([{ code: "too_small", path: "title" }]);
  });

  it("rejects a title that is only whitespace", () => {
    const result = CreateTodoInput.safeParse({ userId: 1, title: "   " });
    expect(issuesOf(result)).toEqual([{ code: "too_small", path: "title" }]);
  });

  it("rejects a title longer than 200 characters", () => {
    const result = CreateTodoInput.safeParse({
      userId: 1,
      title: "a".repeat(201),
    });
    expect(issuesOf(result)).toEqual([{ code: "too_big", path: "title" }]);
  });

  it("rejects a missing userId", () => {
    const result = CreateTodoInput.safeParse({ title: "Buy milk" });
    expect(issuesOf(result)).toEqual([
      { code: "invalid_type", path: "userId" },
    ]);
  });

  it("rejects a missing title", () => {
    const result = CreateTodoInput.safeParse({ userId: 1 });
    expect(issuesOf(result)).toEqual([{ code: "invalid_type", path: "title" }]);
  });
});

describe("UpdateTodoInput", () => {
  it("accepts an update with only a title", () => {
    expect(UpdateTodoInput.parse({ id: 1, title: "New" })).toEqual({
      id: 1,
      title: "New",
    });
  });

  it("accepts an update with only completed set to false", () => {
    expect(UpdateTodoInput.parse({ id: 1, completed: false })).toEqual({
      id: 1,
      completed: false,
    });
  });

  it("accepts an update with both title and completed", () => {
    expect(
      UpdateTodoInput.parse({ id: 1, title: "New", completed: true }),
    ).toEqual({ id: 1, title: "New", completed: true });
  });

  it("rejects an update with neither title nor completed", () => {
    const result = UpdateTodoInput.safeParse({ id: 1 });
    expect(issuesOf(result)).toEqual([{ code: "custom", path: "" }]);
  });

  it("rejects an empty title", () => {
    const result = UpdateTodoInput.safeParse({ id: 1, title: "" });
    expect(issuesOf(result)).toContainEqual({
      code: "too_small",
      path: "title",
    });
  });

  it("rejects an invalid id", () => {
    const result = UpdateTodoInput.safeParse({ id: 0, title: "New" });
    expect(issuesOf(result)).toEqual([{ code: "too_small", path: "id" }]);
  });

  it("rejects a missing id", () => {
    const result = UpdateTodoInput.safeParse({ title: "New" });
    expect(issuesOf(result)).toContainEqual({
      code: "invalid_type",
      path: "id",
    });
  });
});

describe("DeleteTodoInput", () => {
  it("accepts confirm set to true", () => {
    expect(DeleteTodoInput.parse({ id: 1, confirm: true })).toEqual({
      id: 1,
      confirm: true,
    });
  });

  it("rejects confirm set to false", () => {
    const result = DeleteTodoInput.safeParse({ id: 1, confirm: false });
    expect(issuesOf(result)).toEqual([
      { code: "invalid_value", path: "confirm" },
    ]);
  });

  it("rejects a missing confirm", () => {
    const result = DeleteTodoInput.safeParse({ id: 1 });
    expect(issuesOf(result).map((i) => i.path)).toEqual(["confirm"]);
  });

  it("rejects a truthy non-boolean confirm", () => {
    expect(DeleteTodoInput.safeParse({ id: 1, confirm: "true" }).success).toBe(
      false,
    );
  });

  it("rejects an invalid id", () => {
    const result = DeleteTodoInput.safeParse({ id: 100001, confirm: true });
    expect(issuesOf(result)).toEqual([{ code: "too_big", path: "id" }]);
  });
});

describe("TodoSchema", () => {
  const todo = { id: 1, userId: 2, title: "Buy milk", completed: false };

  it("accepts a valid todo from the API", () => {
    expect(TodoSchema.parse(todo)).toEqual(todo);
  });

  it("accepts an empty title because responses are not trimmed or length-checked", () => {
    expect(TodoSchema.safeParse({ ...todo, title: "" }).success).toBe(true);
  });

  it("strips unknown keys", () => {
    expect(TodoSchema.parse({ ...todo, extra: "x" })).toEqual(todo);
  });

  it("accepts a title of exactly 1000 characters", () => {
    const title = "a".repeat(1000);
    expect(TodoSchema.parse({ ...todo, title }).title).toBe(title);
  });

  it("rejects a title longer than 1000 characters", () => {
    const result = TodoSchema.safeParse({ ...todo, title: "a".repeat(1001) });
    expect(issuesOf(result)).toEqual([{ code: "too_big", path: "title" }]);
  });

  it("rejects a todo with a missing field", () => {
    const result = TodoSchema.safeParse({ ...todo, title: undefined });
    expect(issuesOf(result)).toEqual([{ code: "invalid_type", path: "title" }]);
  });

  it("rejects a todo with a wrong type", () => {
    const result = TodoSchema.safeParse({ ...todo, completed: "no" });
    expect(issuesOf(result)).toEqual([
      { code: "invalid_type", path: "completed" },
    ]);
  });

  it("rejects an id outside the allowed range", () => {
    const result = TodoSchema.safeParse({ ...todo, id: 0 });
    expect(issuesOf(result)).toEqual([{ code: "too_small", path: "id" }]);
  });

  it("rejects null", () => {
    expect(TodoSchema.safeParse(null).success).toBe(false);
  });
});

describe("UserSchema", () => {
  const user = {
    id: 1,
    name: "Ada Lovelace",
    username: "ada",
  };

  it("accepts a valid user from the API", () => {
    expect(UserSchema.parse(user)).toEqual(user);
  });

  it("strips unknown keys", () => {
    expect(UserSchema.parse({ ...user, phone: "123" })).toEqual(user);
  });

  it.each(["name", "username"])(
    "accepts a %s of exactly 1000 characters",
    (field) => {
      const value = "a".repeat(1000);
      expect(UserSchema.parse({ ...user, [field]: value })).toMatchObject({
        [field]: value,
      });
    },
  );

  it.each(["name", "username"])(
    "rejects a %s longer than 1000 characters",
    (field) => {
      const result = UserSchema.safeParse({
        ...user,
        [field]: "a".repeat(1001),
      });
      expect(issuesOf(result)).toEqual([{ code: "too_big", path: field }]);
    },
  );

  it("strips the email the API sends, so it never reaches the agent", () => {
    const parsed = UserSchema.parse({ ...user, email: "ada@example.com" });
    expect(parsed).toEqual(user);
    expect(parsed).not.toHaveProperty("email");
  });

  it("accepts a user that has no email", () => {
    expect(UserSchema.safeParse(user).success).toBe(true);
  });

  it("rejects a user with a missing field", () => {
    const result = UserSchema.safeParse({ ...user, username: undefined });
    expect(issuesOf(result)).toEqual([
      { code: "invalid_type", path: "username" },
    ]);
  });

  it("rejects a user with a wrong type", () => {
    const result = UserSchema.safeParse({ ...user, name: 5 });
    expect(issuesOf(result)).toEqual([{ code: "invalid_type", path: "name" }]);
  });

  it("rejects an id outside the allowed range", () => {
    const result = UserSchema.safeParse({ ...user, id: 100001 });
    expect(issuesOf(result)).toEqual([{ code: "too_big", path: "id" }]);
  });

  it("rejects undefined", () => {
    expect(UserSchema.safeParse(undefined).success).toBe(false);
  });
});
