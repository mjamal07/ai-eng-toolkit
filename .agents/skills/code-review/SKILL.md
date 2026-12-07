---
name: code-review
description: Review a code change against the team checklist. Use when asked to review a diff, branch, PR or file.
---

# Code review

1. Get the change (or use the files the user names):
   - Find the repo's default branch with `git symbolic-ref --short refs/remotes/origin/HEAD`. Don't assume `main`.
   - If it can't be found, ask the user which branch to compare against.
   - Then run `git diff <default-branch>...HEAD`
   - Also check for uncommitted changes with `git status --short`. If there are any, review them too: run `git diff HEAD` and read any untracked files it lists as `??`.
2. Check every item in references/checklist.md
3. Report one table: severity (high / medium / low) | file:line | issue | suggested fix
   - If you reviewed uncommitted changes, say so in the report (for example "Includes uncommitted changes") and mark which findings are in them.
4. End with a one-line verdict: "Ready to merge" or "Needs changes"
5. Never edit files during a review
