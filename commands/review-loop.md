---
description: Run the review loop (review, verify, judge, fix, re-review, learn) with no further prompts, at most 3 passes
argument-hint: "[PR number | blank for the current branch] [passes: 1-3, default 2]"
---

Use the code-reviewer agent on: $ARGUMENTS

Run the whole loop without asking me anything further: review, verify, judge, fix confirmed bugs only, re-review, and the retro at the end. Use 2 passes unless I gave a number from 1 to 3; never more than 3. Leave fixes uncommitted (for a PR, save them as a patch and do not touch my branch). When it ends, tell me in under 200 words what was found, what was fixed, what is still open and where the reports are.
