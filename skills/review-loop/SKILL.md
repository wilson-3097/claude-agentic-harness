---
name: review-loop
description: Run the review loop (review, verify, judge, fix, re-review, learn) with no further prompts, 3 passes, 4 for a very large change; I confirm any more
disable-model-invocation: true
argument-hint: "[PR number | blank for the current branch] [passes: 1-4, default {{PASSES}}]"
---

Use the code-reviewer agent on: $ARGUMENTS

Only if I asked for a second opinion, and the Superpowers code-review skill or `/code-review` is available: run it first on the same target, save its findings to `{{REPORTS_DIR}}/second-opinion-<timestamp>.md` (file, line and failing scenario per item), and pass `second-opinion: <that path>` to the code-reviewer. Its findings are verified and judged like any other. Otherwise skip this step.

Run the whole loop without asking me anything further: review, verify, judge, fix confirmed bugs only, re-review, and the retro at the end. Pass cap: {{PASSES}} unless I gave a number from 1 to 4 (a very large change may use 4). Ask me before any pass beyond the cap. A cap of 1 is a single review: no judge, fix, re-review or retro, and the summary says so. Never commit, push or touch my branch. For a PR, save the fixes as a patch for me to apply; on my local branch, leave them as uncommitted changes. When it ends, tell me in under 200 words what was found, what was fixed, what is still open and where the reports are.
