---
description: Run the full review loop (review, verify, judge, fix, re-review, learn) with no further prompts
argument-hint: "[PR number | blank for the current branch] [max passes, default 3]"
---

Use the code-reviewer agent on: $ARGUMENTS

Run the whole loop without asking me anything further: review, verify, judge, fix confirmed bugs only, re-review, and the retro at the end. Use 3 passes unless I gave another number. Leave fixes uncommitted. When it ends, tell me in under 200 words what was found, what was fixed, what is still open and where the reports are.
