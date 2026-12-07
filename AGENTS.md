# ai-eng-toolkit

Reusable kit of Cursor rules, commands, a shared code-review skill, hooks, and a TypeScript MCP server. Install it into a repo so every developer gets the same agent setup.

## Stack

- Node.js 22.12+
- TypeScript
- Vitest
- ESLint
- Prettier

## Folder map

- `.cursor/rules` — project rules agents follow
- `.cursor/commands` — reusable Cursor commands
- `.cursor/hooks` — Cursor hooks
- `.agents/skills/code-review` — shared code-review skill
- `mcp-server/src` — TypeScript MCP server; its tests sit beside their source as `name.test.ts`
- `tests` — hook tests
- `scripts` — install and packaging scripts
- `docs` — documentation
- `.github/workflows` — CI workflows

## Commands

```bash
npm run lint          # eslint .
npm run typecheck     # tsc --noEmit
npm test              # vitest run --passWithNoTests
npm run format        # prettier --write .
npm run format:check  # prettier --check .
```
