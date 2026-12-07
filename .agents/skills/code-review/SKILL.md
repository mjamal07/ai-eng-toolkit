---
name: code-review
description: Review a code change against the team checklist. Use when asked to review a diff, branch, PR or file.
---

# Code review

1. Get the change: `git diff main...HEAD` (or the files the user names)
2. Check every item in references/checklist.md
3. Report one table: severity (high / medium / low) | file:line | issue | suggested fix
4. End with a one-line verdict: "Ready to merge" or "Needs changes"
5. Never edit files during a review
6. Does any claim of "it worked" rest on actual evidence (a test, an output, a log), not on assumption?
