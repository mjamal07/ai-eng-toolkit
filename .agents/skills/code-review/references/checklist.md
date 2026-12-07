# Review checklist

## Correctness

- Does it do what the change claims? Any edge case missed (empty, null, huge input)?
- Did it invent an API contract or data shape without saying so?
- Does any claim of "it worked" rest on actual evidence (a test, an output, a log), not on assumption?

## Errors

- Typed errors with a stable `code`? No `catch (err: any)`, no empty catch?
- Expected outcomes returned as a result union, not thrown?

## Safety

- Untrusted input validated with zod?
- Every HTTP call has a timeout? Retries capped?
- No secrets, tokens or customer data in code or logs?
- Flag any change to .cursor/ (hooks, mcp.json, rules) or to ALLOW_WRITES as high severity: these change what the AI may do.

## Style

- Follows .cursor/rules/coding-standards.mdc (naming, async/await, no `any`)?
- Logic copy-pasted when it should be a shared helper?

## Tests

- New behaviour has tests for the happy path, invalid input and failures?
