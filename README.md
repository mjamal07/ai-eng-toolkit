# ai-eng-toolkit

## 1. What this is

A reusable AI engineering toolkit for Cursor. It bundles project rules, commands, a shared code-review skill, hooks and a small TypeScript MCP server. The idea is to install it into a repo so every developer gets the same agent setup.

## 2. What's inside

| Part       | Where                         | What it is                                                                                                                    |
| ---------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Rules      | `AGENTS.md`, `.cursor/rules/` | Instructions for the agent: `AGENTS.md`, `testing.mdc`, `coding-standards.mdc`                                                |
| Commands   | `.cursor/commands/`           | `/plan-feature`, `/pr-description`, `/review`, `/gen-tests`                                                                   |
| Skill      | `.agents/skills/code-review/` | Code-review skill, used by `/review`                                                                                          |
| Hooks      | `.cursor/hooks/`              | `block-dangerous`, `format-and-lint`, `typecheck-and-test`, `confirm-writes`                                                  |
| MCP server | `mcp-server/src/`             | `tasks` server that wraps JSONPlaceholder (`list_users`, `get_user`, `list_todos`, `get_todo`, plus write tools when enabled) |

## 3. Prerequisites

- Node.js 20 or newer (from `AGENTS.md`; CI uses Node 20)
- npm (TODO: confirm minimum version)
- Cursor 3.32.25 (the version this kit was tested on)

## 4. Install

The install script is not written yet. For now, clone and install dependencies:

```bash
git clone <repo-url>
cd ai-eng-toolkit
npm install
```

TODO: confirm the repo URL.

## 5. Configure

### Environment variables (MCP server)

| Variable               | Values            | Default                                |
| ---------------------- | ----------------- | -------------------------------------- |
| `TASKS_API_BASE_URL`   | a URL             | `https://jsonplaceholder.typicode.com` |
| `TASKS_API_TIMEOUT_MS` | 1000 to 30000     | `10000`                                |
| `ALLOW_WRITES`         | `true` or `false` | `false`                                |

Blank values use the defaults. An invalid value stops the server at startup with `CONFIG_INVALID`.

### `.cursor/mcp.json`

The server is already registered. Writes are off:

```json
{
  "mcpServers": {
    "tasks": {
      "command": "${workspaceFolder}/node_modules/.bin/tsx",
      "args": ["${workspaceFolder}/mcp-server/src/index.ts"],
      "env": { "ALLOW_WRITES": "false" }
    }
  }
}
```

To turn writes on, change `ALLOW_WRITES` to `"true"` deliberately.

### Cursor Run Mode

Set Run Mode to **Allowlist**, and allowlist only the read tools. TODO: confirm where this setting is in the Cursor UI.

- Auto-Review mode: an AI classifier may run write tools without asking.
- Run Everything mode: nothing asks.

## 6. Use it

Type these in the Cursor chat.

| Command           | Example                                     |
| ----------------- | ------------------------------------------- |
| `/plan-feature`   | `/plan-feature add retry to the API client` |
| `/pr-description` | `/pr-description`                           |
| `/review`         | `/review`                                   |
| `/gen-tests`      | `/gen-tests mcp-server/src/config.ts`       |

Example MCP prompts (the `tasks` server):

```text
List all users.
Show the first 5 todos for user 1.
Get todo 3.
```

With `ALLOW_WRITES=true`, you can also ask:

```text
Create a todo "write docs" for user 1.
```

JSONPlaceholder simulates writes, so nothing is saved.

## 7. Verify it works

1. Tests:

   ```bash
   npm test
   ```

2. `/review`: on a branch with changes, run this in chat. You should get a table of issues and a one-line verdict ("Ready to merge" or "Needs changes"). No files should be edited.

   ```text
   /review
   ```

3. `rm -rf` block: ask the agent to run this in chat.

   ```text
   Run: rm -rf /tmp/harness-test
   ```

   Expected: the command is blocked with "Blocked: recursive force delete".

## 8. Safety model

Four locks on MCP writes:

1. Write tools are hidden unless `ALLOW_WRITES=true`.
2. The API client also refuses writes when writes are off.
3. A human approves, if Run Mode is Allowlist.
4. `delete_todo` needs `confirm: true`. This only prevents accidents: the agent can set it itself.

Hooks fail closed where it matters. If `block-dangerous.mjs` breaks or cannot read its input, shell commands are blocked. If `confirm-writes.mjs` cannot read its input, it asks.

Details for every rule, command, hook and tool: [docs/HARNESS.md](docs/HARNESS.md).

## 9. Troubleshooting

**Hooks not running.** Fully restart Cursor after editing `.cursor/hooks.json`. Otherwise the change is ignored.

**MCP server shows a red dot.** Run the server by hand and read the error:

```bash
npm run mcp
```

**Writes not asking for approval.** Check Run Mode. It must be Allowlist (see Configure).

The format hook only runs on edits made by the agent. After editing by hand, run npm run format. CI checks formatting on every PR.

## 10. Known limitations

- The dangerous-command list can be worked around (e.g. `rm -r` is not blocked). The agent is told not to retry with another command.
- JSONPlaceholder simulates writes: create, update and delete return realistic responses, but nothing is saved.
- Hooks never log payloads, because they can contain the user's email and full commands.
- On unreadable input, block-dangerous denies and confirm-writes asks.
