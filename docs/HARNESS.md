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

| Hook                     | When                                                                                                 | What it does                                                                                                                                        | If the hook breaks                                |
| ------------------------ | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `block-dangerous.mjs`    | Before any shell command                                                                             | Denies `rm -rf`, force push, `git reset --hard`, `DROP TABLE`, piping downloads into a shell. Asks before `git push` and `npm publish`              | **Fail-closed:** commands are blocked             |
| `format-and-lint.mjs`    | After the agent edits a file                                                                         | Runs Prettier (`.ts`, `.js`, `.mjs`, `.json`, `.md`) and `eslint --fix` (`.ts`, `.js`, `.mjs`) on that file. Also writes an edit marker (see below) | Never blocks; CI and the stop hook catch problems |
| `typecheck-and-test.mjs` | When the agent finishes, only if it edited files in that conversation (unknown conversation: always) | Runs typecheck, lint and tests. If they fail, sends the agent back to fix them (max 3 times)                                                        | The agent finishes normally                       |
| `confirm-writes.mjs`     | Before any MCP tool call                                                                             | Answers "ask" for `create_todo`, `update_todo`, `delete_todo`                                                                                       | The other locks still apply                       |

**Edit marker.** After any file edit (whatever the file type), `format-and-lint.mjs` writes an empty marker file to `<OS temp folder>/ai-eng-toolkit/<conversation-id>.edited`. The conversation id is sanitised to letters, digits and dashes. The stop hook looks for that file: no marker means the agent edited nothing, so it finishes without running any checks. The marker stays for the rest of the conversation, so later turns run the checks too. If the conversation id is missing or empty once sanitised, there is no marker path and the stop hook always runs its checks.

**`.cursor/hooks/lib/edit-marker.mjs` is a shared helper, not a hook.** It exports `markerPath()`, which both of those hooks use. It is not in `hooks.json`, so it does not appear in the Hooks panel (which shows 4 hooks). Copy it along with the hooks.

**On unreadable input**, `block-dangerous.mjs` denies the command and `confirm-writes.mjs` asks.

## Code formatting

Run `npm run format` (`prettier --write .`) after editing files by hand. The format hook only covers edits made by the agent. `npm run format:check` (`prettier --check .`) changes nothing; CI runs it.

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
- **Warnings** (listed in the summary; none of them stops the install):
  - Not a Git repository (`/review` and `/pr-description` compare Git branches).
  - No `package.json` (the stop hook runs `npm run typecheck`, `lint` and `test`).
  - `package.json` is not valid JSON, so its scripts could not be checked.
  - `package.json` is missing scripts among `lint`, `typecheck` and `test` (without them the stop hook keeps sending the agent back).
  - The `test` script is npm's "no test specified" placeholder, which always fails.
  - `prettier` or `eslint` is not in `dependencies` or `devDependencies` (the format hook runs them after every agent edit).
  - With `--with-mcp`: `package.json` does not have `"type": "module"`.
  - Node is older than 22.12.
  - Your `.cursor/hooks.json` differs from the toolkit's, so the toolkit's hooks are not wired up (merge its entries by hand).
  - Your `.cursor/mcp.json` differs from the toolkit's, so the `tasks` server is not registered (merge its entry by hand).

  The `package.json` checks are skipped when it is missing or invalid; the `"type": "module"` check also needs `--with-mcp`. The installer does not check `tsconfig.json`.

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

## MCP errors and failure behaviour

A failed tool call returns `isError: true` with text `CODE: message`. The `field` on an error is not sent to the agent.

| Code               | When it happens                                                                                                                                                                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CONFIG_INVALID`   | A bad env var at startup (`TASKS_API_BASE_URL` not a URL, `TASKS_API_TIMEOUT_MS` not a whole number from 1000 to 30000, `ALLOW_WRITES` not `true` or `false`). The server logs it to stderr and exits; it is never returned from a tool call. |
| `INVALID_INPUT`    | `update_todo` called with neither `title` nor `completed`. Other bad input (wrong types, `limit` outside 1–50, `delete_todo` without `confirm: true`) is rejected by the MCP SDK's own schema validation before the tool runs, with no code.  |
| `NOT_FOUND`        | The upstream API answers 404.                                                                                                                                                                                                                 |
| `WRITE_DISABLED`   | A write is attempted while `ALLOW_WRITES` is not `true` (lock 2; lock 1 normally hides the tools first).                                                                                                                                      |
| `UPSTREAM_TIMEOUT` | The request takes longer than `TASKS_API_TIMEOUT_MS` (after any retries, for reads).                                                                                                                                                          |
| `UPSTREAM_ERROR`   | A network error, a 429 or 5xx that is still failing after the retries (or on a write), or any other non-OK status such as 400 or 403.                                                                                                         |
| `INVALID_RESPONSE` | The upstream reply is not JSON, or its shape does not match the expected schema.                                                                                                                                                              |
| `INTERNAL_ERROR`   | Defined in `server.ts`, not `errors.ts`: any error that is not a `TasksApiError`. The agent sees only "Something went wrong. Check the server logs."                                                                                          |

**Failure behaviour:**

- **Reads retry, writes never do.** `GET` requests are tried up to 3 times in total (2 retries) on network errors, timeouts, 429 and 5xx. Writes (`POST`, `PATCH`, `DELETE`) get one attempt, because a retry could duplicate them. A 404 or other 4xx is never retried.
- **Backoff:** 300 ms, then 600 ms (doubling, capped at 3000 ms). If the response has a numeric `Retry-After` header (seconds), that wait is used instead, also capped at 3000 ms. A `Retry-After` date is ignored.
- **Timeout:** every attempt is cut off after `TASKS_API_TIMEOUT_MS` (default 10000 ms).
- **Responses are validated** against Zod schemas. Data in an unexpected shape becomes `INVALID_RESPONSE` instead of reaching the agent.
- **Unknown errors never leak details.** They are logged to stderr, and the agent gets only `INTERNAL_ERROR`.
- **Logs go to stderr only.** stdout carries the MCP protocol, so the server never writes to it.

## Required Cursor settings

- **Run Mode = Allowlist**, with only the read tools allowlisted. In Auto-Review mode, an AI classifier may run write tools without asking. In Run Everything mode, nothing asks.
- **Fully restart Cursor after editing `.cursor/hooks.json`**, or the change is ignored.
- Ship with `ALLOW_WRITES=false`; turn writes on deliberately.

## CI: `.github/workflows/ci.yml`

- **Runs on:** every pull request, and every push to `main`.
- **Where:** one job on `ubuntu-latest`, with Node 22 (the latest 22.x, with the npm cache).
- **Steps, in order:** `npm ci`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`.
- **Status:** it has not run on a hosted repo yet, so treat it as untested.

## Known limitations

- The dangerous-command list can be worked around (e.g. `rm -r` is not blocked). The agent is told not to retry with another command.
- JSONPlaceholder simulates writes: create, update and delete return realistic responses, but nothing is saved.
- Hooks never log payloads, because they can contain the user's email and full commands.
- Edits made through shell commands (e.g. `sed -i`, `echo > file`) skip the stop hook: they don't write the edit marker, so the checks may not run. CI is the backstop.
- The format hook only covers edits made by the agent. After editing by hand, run `npm run format`.
- Run Mode can't be enforced by the repo. Every developer must set it to Allowlist.
- CI has not run on a hosted repo yet.
- The installer never updates files. To pick up a newer toolkit, copy the kit files by hand.
