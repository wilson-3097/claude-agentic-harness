# Evals

Recall and precision are measured here, per preset, on cases you add.

```bash
node dist/eval.js evals/<case>/expected.json <report-folder>/pass-1/summary.json
```

It prints recall (known bugs found), precision (findings that match a known bug), and what was missed or extra. A finding matches when its path is the expected path (or ends with `/` plus the expected path) and its line is within 3 of the expected line; an expected bug with no line matches on the path alone.

## Cases

- `invoice-shop`: 4 bugs planted by the author in a 5-file toy repo (auth bypass, a broken caller, truncating rounding, unrounded tax). It exercises the scoring plumbing end to end.

## Your own cases build themselves

At the end of every loop in which a judge ran, the reviewer saves a case from the judge's verdicts to `~/.claude/review-reports/<repo>/evals/<branch-or-PR-number>-pass-<N>.json`. Confirmed bugs are `expected`; claims the judge refuted are `notBugs` (the reviewer should not raise them again). Nothing to run or pass. The case stays on your machine.

```bash
node ~/.claude/review-reports/eval.cjs <case.json> <summary.json> --min-recall 1 --max-false-alarms 0
```

Re-review the same branch after a change to the harness, score the new `summary.json`, and a changed number is a real signal. The exit code is 1 when a gate fails. The truth is the judge's, not a human's: a regression check, not proof. Edit the case by hand when you know better.

## Record a bug the review missed

```bash
node ~/.claude/review-reports/eval.cjs escape ~/.claude/review-reports/<repo> <branch-or-PR> "Check that a count shown to the user is not made from page rows" --match "count|total" --path src/list.js
```

It adds the bug to `<repo>/evals/<branch-or-PR>-escapes.json` and a `miss` lesson to `<repo>/lessons.md`, so the next review checks for it. `--match` is tested against finding titles, and against release gates, because some bugs only show in the running system. The regex decides whether the bug counts as found, so make it as narrow as the bug.

## Add a real case by hand

1. Pick a past PR whose bugs were found later (a revert, a hotfix, a bug report that names the PR).
2. Write `expected.json` with those bugs (file and line).
3. Run the review on the PR as it was before the fix, then score it.

Ten or twenty real cases, scored per preset, turn "thorough" into a number you can track.
