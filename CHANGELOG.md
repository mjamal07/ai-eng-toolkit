# Changelog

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
