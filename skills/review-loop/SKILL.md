---
name: review-loop
description: Run the review loop (review, verify, judge, fix, re-review, learn) with no further prompts, {{PASSES}} passes; I confirm any more
disable-model-invocation: true
argument-hint: "[PR number | blank for the current branch] [passes: 1-{{PASSES_MAX}}, default {{PASSES}}]"
---

Use the code-reviewer agent on: $ARGUMENTS

Only if I asked for a second opinion, and the Superpowers code-review skill or `/code-review` is available: run it first on the same target, save its findings to `{{REPORTS_DIR}}/second-opinion-<timestamp>.md` (file, line and failing scenario per item), and pass `second-opinion: <that path>` to the code-reviewer. Its findings are verified and judged like any other. Otherwise skip this step.

Run the whole loop without asking me anything further: review, verify, judge, fix confirmed bugs only, re-review, and the retro at the end. Pass cap: {{PASSES}} unless I gave a number from 1 to {{PASSES_MAX}}. Ask me before any pass beyond the cap. A change over the size gate is not stopped (`size-ok`): tell me its size and the token ceiling first, then carry on. A cap of 1 is a single review: no judge, fix, re-review or retro, and the summary says so. Never commit, push or touch my branch. For a PR, save the fixes as a patch for me to apply; on my local branch, leave them as uncommitted changes. Its replies start `REVIEW RUNNING` each time it waits for its helpers: that is progress, not the result, so wait and leave the reviewed tree alone until one starts `REVIEW DONE` (or `REVIEW NEEDS ANSWER`, which you bring to me).

After `REVIEW DONE`, try it live before you call the change done, because reading code misses what only shows when it runs:
1. Settle the open release gates you can check yourself, read-only. Ask me for the rest in one message.
2. Run the report's "Try it live" journeys (at most 5) through the real product, as the user would. Use only an environment, data and actions that I or the repo's profile allow. If none is allowed or it cannot run, skip the run. If the repo has a checklist (`{{REPORTS_DIR}}/<repo-name>/checklist.md`, kept by the `verify-checklist` skill), add these journeys and the gates to it either way, and record each result there with the version it was seen on (`blocked` when the run was skipped).
3. A script or test you wrote for this counts as evidence only if it fails on the code before the fix.
4. Fix nothing on your own here: a journey that fails is a new finding, so report it with what you did and what you saw. If the review had called that code fine, record it (`eval.cjs escape`, see Lessons in the code-reviewer).

Then tell me in under 200 words what was found, what was fixed, which gates are open, which journeys passed, failed or were not run, and where the reports are. With a gate open or a journey not run, say "reviewed, not proven live", never "done" or "ready".
