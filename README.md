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
| Installer  | `scripts/install.mjs`         | Copies the kit into another project; never overwrites files (see [section 5](#5-use-it-in-your-own-project))                  |
| Docs       | `docs/HARNESS.md`             | What every piece does, MCP errors, CI and known limitations                                                                   |

## 3. Prerequisites

- Node 22.12+ (see `.nvmrc`). Check with `node -v`.
- npm 10+
- Check your Cursor version under Cursor > About Cursor. Tested on 3.32.25; other versions may name settings differently.
- Git: the `/review` and `/pr-description` commands compare against your default branch, so make sure it exists locally

## 4. Clone and install

To work on the toolkit itself, clone it and install dependencies before you open the folder in Cursor. To use the kit in another project, see [Use it in your own project](#5-use-it-in-your-own-project).

(TODO: approved company repo pending)

```bash
git clone <repo-url>
cd ai-eng-toolkit
npm ci
```

Run `npm ci` before opening the folder in Cursor. `.cursor/mcp.json` runs `node_modules/.bin/tsx`, so that binary has to exist first.

`npm ci` matches CI. `npm install` also works.

A normal clone sets origin/HEAD automatically. If /review asks which branch to compare against, run: `git remote set-head origin --auto`

Then [set up Cursor](#6-set-up-cursor).

## 5. Use it in your own project

Install the kit into another project with the install script:

```bash
node <path-to>/ai-eng-toolkit/scripts/install.mjs <your-project> [--with-mcp] [--dry-run]
```

- `--with-mcp` also copies the `tasks` MCP server and `.cursor/mcp.json`. Your project then needs `"type": "module"` in `package.json` and a `tsconfig.json` that typechecks `mcp-server/src` (Node types, i.e. `@types/node` and `"types": ["node"]`, and a module setting that allows top-level await, such as `nodenext`). The script warns about `"type": "module"` but does not check your `tsconfig.json`.
- `--dry-run` shows what would happen without changing anything. Try it first.

**Prerequisite:** make sure `npm run lint`, `npm run typecheck` and `npm test` already work in your project. The kit's hooks run them. Also install Prettier and ESLint (`npm i -D prettier eslint`), because the format hook runs them after every agent edit.

**What gets copied:**

- `.cursor/rules/`, `.cursor/commands/`, `.cursor/hooks/` and `.cursor/hooks.json`
- `.agents/skills/code-review/`
- an `AGENTS.md` template with TODOs to fill in (only if you have no `AGENTS.md`)
- with `--with-mcp`: `.cursor/mcp.json` and `mcp-server/src/`

Test files are not copied.

**Existing files are never overwritten or deleted.** If a file already exists, the script leaves it alone.

**Re-running is safe.** The summary lists each existing file one of two ways:

- **Already up to date**: your file is identical to the toolkit's.
- **Kept yours, differs from the toolkit**: your file is different, so it was kept. Compare it with the toolkit's version and merge by hand. If `.cursor/hooks.json` differs, the toolkit's hooks are not wired up until you merge its entries.

Your own `AGENTS.md` is always kept and never compared.

**Updating.** The script never updates files. Kit files you never changed (e.g. the hooks) can be copied over from the toolkit by hand; copy all of `.cursor/hooks/` including `lib/`. Merge by hand only the files you changed yourself.

**Next steps:**

1. Make sure `npm run lint`, `npm run typecheck` and `npm test` already work in your project.
2. Fill in the TODOs in `AGENTS.md`.
3. With `--with-mcp`: install the packages the script names (if any are missing).
4. [Set up Cursor](#6-set-up-cursor). The install script also prints the restart, Run Mode, Hooks panel, and MCPs tab checks.

## 6. Set up Cursor

Use these steps after [Clone and install](#4-clone-and-install). Use the same steps after [Use it in your own project](#5-use-it-in-your-own-project).

1. Fully restart Cursor. Quit with Cmd + Q, then reopen the project so the hooks load.
2. Set Run Mode to Allowlist: **Cursor Settings → Agents → Execution and Approvals → Run Mode → Allowlist**. Run Mode is a per-user setting. The repo can't enforce it, so every developer must set it.
3. Check the Hooks panel shows 4 hooks.
4. Check the MCPs tab shows `tasks` with a green dot. This applies in this repo, and in your own project when you installed with `--with-mcp`.
5. Allowlist only the 4 read tools. Click **Add to allowlist** the first time each of `list_users`, `get_user`, `list_todos` and `get_todo` asks. Never allowlist `create_todo`, `update_todo` or `delete_todo`.

- Auto-Review mode: an AI classifier may run write tools without asking.
- Run Everything mode: nothing asks.

## 7. Configure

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

The tasks MCP server needs internet access to jsonplaceholder.typicode.com (tests don't).

In Cursor's MCPs tab, make sure the tasks server is switched on. The green-dot check is in [Set up Cursor](#6-set-up-cursor).

## 8. Use it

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

## 9. Verify it works

1. Checks:

   ```bash
   npm run lint
   npm run format:check
   npm run typecheck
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

## 10. Safety model

Four locks on MCP writes:

1. Write tools are hidden unless `ALLOW_WRITES=true`.
2. The API client also refuses writes when writes are off.
3. A human approves, if Run Mode is Allowlist.
4. `delete_todo` needs `confirm: true`. This only prevents accidents: the agent can set it itself.

Hooks fail closed where it matters. If `block-dangerous.mjs` breaks or cannot read its input, shell commands are blocked. If `confirm-writes.mjs` cannot read its input, it asks.

Details for every rule, command, hook and tool: [docs/HARNESS.md](docs/HARNESS.md).

Every MCP error code and how failures and retries behave: [MCP errors and failure behaviour](docs/HARNESS.md#mcp-errors-and-failure-behaviour).

## 11. Troubleshooting

**Hooks not running.** Fully restart Cursor after editing `.cursor/hooks.json`. Otherwise the change is ignored.

**MCP server shows a red dot.** Run the server by hand and read the error:

```bash
npm run mcp
```

**Writes not asking for approval.** Check Run Mode. It must be Allowlist (see [Set up Cursor](#6-set-up-cursor)).

**Formatting is off after editing by hand.** The format hook only runs on edits made by the agent. After editing by hand, run:

```bash
npm run format
```

CI runs `npm run format:check` on every PR.

**A hook fails with "command not found".** Hooks run with Node and npm, so Cursor can't see Node on its PATH. Start Cursor from a terminal or use the full path to node.

**Checks didn't run when the agent finished.** The stop hook only runs after the agent edited files in that conversation.

## 12. Known limitations

- The dangerous-command list can be worked around (e.g. `rm -r` is not blocked). The agent is told not to retry with another command.
- JSONPlaceholder simulates writes: create, update and delete return realistic responses, but nothing is saved.
- Hooks never log payloads, because they can contain the user's email and full commands.
- Edits made through shell commands (e.g. `sed -i`, `echo > file`) skip the stop hook, so the checks may not run. CI is the backstop.
- The format hook only covers edits made by the agent.
- Run Mode can't be enforced by the repo. Every developer must set it to Allowlist.
- CI has not run on a hosted repo yet.
- The installer never updates files. To pick up a newer toolkit, copy the kit files by hand.
