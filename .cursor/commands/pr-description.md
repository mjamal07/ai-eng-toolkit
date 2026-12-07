Write a PR description for the changes on this branch.

First find the repo's default branch with
`git symbolic-ref --short refs/remotes/origin/HEAD` (don't assume `main`).
If it can't be found, ask the user which branch to compare against.
Then diff against it: `git diff <default-branch>...HEAD`.

- What changed and why
- How to test it
- Risks or follow-ups
  Keep it short. Don't invent changes that aren't in the diff.
