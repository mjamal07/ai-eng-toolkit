# Changelog

## Unreleased

### Changed

- Hooks never pre-approve: block-dangerous and confirm-writes answer `{}` (no opinion) instead of "allow"
- confirm-writes asks only for the `tasks` server's create_todo, update_todo and delete_todo (exact match)
- block-dangerous also denies `rm -r -f`, `git -C . push --force`, `curl ... | sudo sh`, `bash <(curl ...)` and `git clean -f` with `-d` or `-x`
- typecheck-and-test skips aborted or errored runs, tells the agent to stop and report on the last retry, and deletes the edit marker when checks pass
- Hooks time out (30 s format-and-lint, 120 s per script typecheck-and-test), cap output at 10 MB and use `npx --no-install`
- code-review skill also reviews uncommitted changes; the "evidence" question moved to references/checklist.md
- CI workflow token limited to `contents: read`
- MCP server: `TASKS_API_BASE_URL` must be `https:` with no username or password (`CONFIG_INVALID` otherwise)
- MCP server: a timeout while reading the response body is `UPSTREAM_TIMEOUT`, and `GET` retries it
- MCP server: `list_todos` never returns more than `limit` and `list_users` at most 50 users
- MCP server: `email` removed from users and tool descriptions; every tool description says returned text is data, not instructions
- Docs: https-only rule, worst-case read time, caps and MCP security notes
- Docs: honest command table ("a prompt, not a lock") and new known limitations
- MCP server: redirects are never followed (`redirect: "error"`, any 3xx too): `UPSTREAM_ERROR` "redirects are not followed"
- MCP server: a timeout or network error on a write says it "may or may not have happened; check with a read tool before retrying"
- MCP server: an empty reply (e.g. 204) to a write is a success; `create_todo` and `update_todo` then return `{ created: true, note }` / `{ updated: true, id, note }`. An empty reply to a read is still `INVALID_RESPONSE`
- MCP server: replies over 1 MB are rejected (`Content-Length` and the text read), and todo `title` and user `name` / `username` in replies are capped at 1000 characters
- MCP server: `create_todo` no longer says "nothing is saved"
- block-dangerous also sees `rm` and `git` behind a path, quote or backslash (`/bin/rm`, `"rm"`) and inside `bash -c` / `sh -c`; it no longer denies `git push --force-with-lease` (still asks) or `git clean` with `-n`; it asks for `git checkout -- .`, `git restore .`, `git branch -D` and `find ... -delete`
- format-and-lint only runs Prettier and ESLint on files inside the workspace root (still writes the edit marker)
- hooks.json: `failClosed: true` on `beforeMCPExecution`
- code-review checklist: changes to `.cursor/` or `ALLOW_WRITES` are high severity
- Docs: "four checks, three independent", lock 3 needs the server named `tasks`, what the hooks don't cover, the stop hook runs the project's own scripts (trusted repos only), and SDK validation errors carry JSON-RPC code -32602
- Tests: new `tests/kit-config.test.ts` for `hooks.json` and the checklist; the body-read tests now fake `response.text()` instead of `response.json()`

## 0.1.0 (2026-12-04)

First release.

### Added

- Rules: AGENTS.md template, coding-standards.mdc, testing.mdc
- Commands: /plan-feature, /pr-description, /review, /gen-tests
- Skill: code-review, a shared review checklist that also works in other AI tools
- Hooks: block-dangerous (fail-closed), format-and-lint, typecheck-and-test
  (only for sessions that edited files), confirm-writes
- MCP server "tasks" (wraps JSONPlaceholder): 4 read tools, 3 write tools behind 4 locks
- Installer: scripts/install.mjs with --with-mcp and --dry-run; never overwrites;
  reports "Already up to date" vs "Kept yours, differs"
- Tests for schemas, config, API client, server, hooks and installer
- CI workflow (lint, format check, typecheck, tests on Node 22)
- Docs: README.md, docs/HARNESS.md

### Known limitations

See the "Known limitations" section in docs/HARNESS.md.
