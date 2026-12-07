Plan this feature before writing any code. Do not edit any files.

If I didn't say which feature to plan, ask me first. Don't guess.

First read AGENTS.md, the relevant rules in .cursor/rules/, and the code
the feature touches. Use real file paths from this repo.

Then give me:

1. **Goal**: one or two sentences on what the feature does, in your own words
2. **Files to create or change**: with real paths, and why each one
3. **Steps in order**: small enough to check one at a time
4. **Risks and edge cases**: invalid input, failures, timeouts, empty data
5. **Tests needed**: happy path, invalid input and failure cases
   (as in .cursor/rules/testing.mdc)
6. **Docs to update**: README.md, docs/HARNESS.md or CHANGELOG.md, if affected
7. **Safety flags**: say clearly if the plan touches .cursor/ (hooks, rules,
   mcp.json), ALLOW_WRITES, secrets, deletes data, or adds a new package
8. **Assumptions and questions**: anything you guessed (e.g. an API's shape),
   and what you need me to decide
9. **Out of scope**: what this plan deliberately does NOT do
10. **Size**: small, medium or large. If large, suggest how to split it

Wait for my approval before writing any code.
