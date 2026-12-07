import { z } from "zod";

// ---------- Building blocks ----------
export const IdSchema = z.number().int().min(1).max(100000);
const TitleSchema = z.string().trim().min(1).max(200);

// ---------- Tool inputs (raw shapes, because the MCP SDK registers shapes) ----------
export const getUserShape = { id: IdSchema };

export const listTodosShape = {
  userId: IdSchema.optional(),
  completed: z.boolean().optional(),
  limit: z.number().int().min(1).max(50).default(20),
};

export const getTodoShape = { id: IdSchema };

export const createTodoShape = {
  userId: IdSchema,
  title: TitleSchema,
  completed: z.boolean().default(false),
};

export const updateTodoShape = {
  id: IdSchema,
  title: TitleSchema.optional(),
  completed: z.boolean().optional(),
};

export const deleteTodoShape = {
  id: IdSchema,
  confirm: z.literal(true, {
    error: "Set confirm: true to delete. This cannot be undone.",
  }),
};

// Full objects, handy for tests and for checks inside handlers
export const ListTodosInput = z.object(listTodosShape);
export const CreateTodoInput = z.object(createTodoShape);
export const UpdateTodoInput = z
  .object(updateTodoShape)
  .refine(
    (input) => input.title !== undefined || input.completed !== undefined,
    {
      message: "Give at least one of title or completed to update",
    },
  );
export const DeleteTodoInput = z.object(deleteTodoShape);

// ---------- API responses: never trust what comes back ----------
// Cap every string, so a hostile or broken API can't flood the agent's context
const MAX_RESPONSE_STRING = 1000;
const ResponseString = z.string().max(MAX_RESPONSE_STRING);

export const TodoSchema = z.object({
  id: IdSchema,
  userId: IdSchema,
  title: ResponseString,
  completed: z.boolean(),
});

export const UserSchema = z.object({
  id: IdSchema,
  name: ResponseString,
  username: ResponseString,
  // No email on purpose: data minimisation. Zod strips it if the API sends one.
});

export type Todo = z.infer<typeof TodoSchema>;
export type User = z.infer<typeof UserSchema>;
