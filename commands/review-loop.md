---
description: Run the review loop (review, verify, judge, fix, re-review, learn) with no further prompts, at most 3 passes
argument-hint: "[PR number | blank for the current branch] [passes: 1-3, default {{PASSES}}]"
---

Use the code-reviewer agent on: $ARGUMENTS

Only if I asked for a second opinion, and the Superpowers code-review skill or `/code-review` is available: run it first on the same target, save its findings to `{{REPORTS_DIR}}/second-opinion-<timestamp>.md` (file, line and failing scenario per item), and pass `second-opinion: <that path>` to the code-reviewer. Its findings are verified and judged like any other. Otherwise skip this step.

Run the whole loop without asking me anything further: review, verify, judge, fix confirmed bugs only, re-review, and the retro at the end. Pass cap: {{PASSES}} unless I gave a number from 1 to 3; never more than 3. Never commit, push or touch my branch. For a PR, save the fixes as a patch for me to apply; on my local branch, leave them as uncommitted changes. When it ends, tell me in under 200 words what was found, what was fixed, what is still open and where the reports are.
