# Harness: what every piece does

Every rule, command, skill, hook and tool in this kit, when it runs, and what it can affect.
Tested on Cursor 3.32.25; older versions untested.

## Rules (always-on knowledge)

| File                                 | When it applies                     | What it can affect         |
| ------------------------------------ | ----------------------------------- | -------------------------- |
| `AGENTS.md`                          | Every chat                          | Nothing; instructions only |
| `.cursor/rules/coding-standards.mdc` | When `.ts` files are involved       | Nothing; instructions only |
| `.cursor/rules/testing.mdc`          | When `*.test.ts` files are involved | Nothing; instructions only |

## Commands (run only when you type them)

| Command           | What it does                                    | What it can affect                                        |
| ----------------- | ----------------------------------------------- | --------------------------------------------------------- |
| `/plan-feature`   | Plans a feature and waits for approval          | Nothing until you approve                                 |
| `/pr-description` | Writes a PR description from the branch diff    | Read-only                                                 |
| `/review`         | Reviews the branch with the `code-review` skill | Read-only; never edits files                              |
| `/gen-tests`      | Writes and runs tests for a named file          | Creates or changes test files only; never the source file |

## Skills

| Skill                         | Used by                                    | What it can affect |
| ----------------------------- | ------------------------------------------ | ------------------ |
| `.agents/skills/code-review/` | `/review` (and Claude Code or Antigravity) | Read-only          |

## Hooks (run automatically)

| Hook                     | When                         | What it does                                                                                                                           | If the hook breaks                                |
| ------------------------ | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `block-dangerous.mjs`    | Before any shell command     | Denies `rm -rf`, force push, `git reset --hard`, `DROP TABLE`, piping downloads into a shell. Asks before `git push` and `npm publish` | **Fail-closed:** commands are blocked             |
| `format-and-lint.mjs`    | After the agent edits a file | Runs Prettier and `eslint --fix` on that file                                                                                          | Never blocks; CI and the stop hook catch problems |
| `typecheck-and-test.mjs` | When the agent finishes      | Runs typecheck, lint and tests. If they fail, sends the agent back to fix them (max 3 times)                                           | The agent finishes normally                       |
| `confirm-writes.mjs`     | Before any MCP tool call     | Answers "ask" for `create_todo`, `update_todo`, `delete_todo`                                                                          | The other locks still apply                       |

The format hook only runs on edits made by the agent. After editing by hand, run npm run format. CI checks formatting on every PR.

**Stop hook only checks when files were edited.** `typecheck-and-test.mjs` runs its checks only if the agent edited files in that conversation. A chat with no edits finishes without running anything. Edits made through shell commands (e.g. `sed -i`, `echo > file`) don't count, so the checks may be skipped after them. CI is the backstop.

## Install script: `scripts/install.mjs`

Run it with `node <path-to>/ai-eng-toolkit/scripts/install.mjs <your-project> [--with-mcp] [--dry-run]`.

| Item                                                                          | Copied                 |
| ----------------------------------------------------------------------------- | ---------------------- |
| `.cursor/rules/`, `.cursor/commands/`, `.cursor/hooks/`, `.cursor/hooks.json` | Always                 |
| `.agents/skills/code-review/`                                                 | Always                 |
| `AGENTS.md` template (with TODOs)                                             | Only if none exists    |
| `.cursor/mcp.json`, `mcp-server/src/`                                         | Only with `--with-mcp` |

Test files (`*.test.*`) are never copied.

- **Never overwrites or deletes.** Existing files are only read, to compare them with the toolkit's. Each is reported as "Already up to date" (identical) or "Kept yours, differs from the toolkit". Your own `AGENTS.md` is kept and not compared.
- **`--with-mcp`:** also copies the `tasks` MCP server and `.cursor/mcp.json`, and prints the `npm i` step if its packages are missing.
- **`--dry-run`:** shows what would be added, without writing anything.
- **Warnings:** it also warns about a missing `package.json` scripts (`lint`, `typecheck`, `test`), missing Prettier or ESLint, a non-Git folder, a Node version below 22.12, and a differing `hooks.json` or `mcp.json`.
- **Prerequisite:** `npm run lint`, `npm run typecheck` and `npm test` must already work in the target project, because the stop hook runs them.

## MCP server: `tasks` (wraps JSONPlaceholder)

| Tool                         | Type        | Notes                                                       |
| ---------------------------- | ----------- | ----------------------------------------------------------- |
| `list_users`, `get_user`     | Read        |                                                             |
| `list_todos`                 | Read        | `limit` 1–50, default 20                                    |
| `get_todo`                   | Read        |                                                             |
| `create_todo`, `update_todo` | Write       | Only exist when `ALLOW_WRITES=true`                         |
| `delete_todo`                | Destructive | Only exists when `ALLOW_WRITES=true`; needs `confirm: true` |

**Four locks on writes:** (1) write tools are hidden unless `ALLOW_WRITES=true`; (2) the API client also refuses writes when off; (3) a human approves, if Run Mode is Allowlist (see below); (4) delete needs `confirm: true`. Lock 4 only prevents accidents: the agent can set it itself.

**Config (env vars):** `TASKS_API_BASE_URL` (default JSONPlaceholder), `TASKS_API_TIMEOUT_MS` (1000–30000, default 10000), `ALLOW_WRITES` (`true`/`false`, default `false`). Blank values use the defaults. Invalid values stop the server at startup with `CONFIG_INVALID`.

## Required Cursor settings

- **Run Mode = Allowlist**, with only the read tools allowlisted. In Auto-Review mode, an AI classifier may run write tools without asking. In Run Everything mode, nothing asks.
- **Fully restart Cursor after editing `.cursor/hooks.json`**, or the change is ignored.
- Ship with `ALLOW_WRITES=false`; turn writes on deliberately.

## Known limitations

- The dangerous-command list can be worked around (e.g. `rm -r` is not blocked). The agent is told not to retry with another command.
- JSONPlaceholder simulates writes: create, update and delete return realistic responses, but nothing is saved.
- Hooks never log payloads, because they can contain the user's email and full commands.
- On unreadable input, block-dangerous denies and confirm-writes asks.
