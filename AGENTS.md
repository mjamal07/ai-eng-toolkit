# ai-eng-toolkit

Reusable kit of Cursor rules, commands, a shared code-review skill, hooks, and a TypeScript MCP server. Install it into a repo so every developer gets the same agent setup.

## Stack

- Node.js 20+
- TypeScript
- Vitest
- ESLint
- Prettier

## Folder map

- `.cursor/rules` — project rules agents follow
- `.cursor/commands` — reusable Cursor commands
- `.cursor/hooks` — Cursor hooks
- `.agents/skills/code-review` — shared code-review skill
- `mcp-server/src` — TypeScript MCP server
- `mcp-server/tests` — MCP server tests
- `scripts` — install and packaging scripts
- `docs` — documentation
- `.github/workflows` — CI workflows

## Lint and tests

```bash
npm run lint   # eslint .
npm test       # vitest run --passWithNoTests
```
