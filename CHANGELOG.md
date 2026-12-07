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
