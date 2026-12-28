# Evals

Recall and precision are measured here, per preset, on cases you add.

```bash
node dist/eval.js evals/<case>/expected.json <report-folder>/pass-1/summary.json
```

It prints recall (known bugs found), precision (findings that match a known bug), and what was missed or extra. A finding matches when it names the expected file and a line or range that comes within 3 lines of the expected line; an expected bug with no line matches on the file alone. One finding counts for one bug. With `match` (a regex) the finding's title decides instead of the line, in the given file if there is one. A release gate whose fact matches also counts, but only for a bug with no path.

## Cases

Each case is a folder with `base/` (the code before), `change/` (the files the branch adds or replaces), `change.txt` (the commit message of the change) and `expected.json` (the answers, which the reviewer never sees).

| Case | Change | Planted bugs | Traps |
|---|---|---|---|
| `invoice-shop` | 5 files, Python | 5: auth bypass, broken caller, truncating rounding, tax left as a fraction, taxed total truncated | none |
| `ci-preview` | 2 files, a GitHub workflow | 1: a deploy secret handed to pull request code | none |
| `desk-booking` | 9 files, TypeScript, tests pass | 5: broken caller in an unchanged file, a move into another organisation's room, a total that counts one page, a boundary, a double refund | 3 places that look wrong and are not |

```bash
npm run build
node dist/fixture.js desk-booking /tmp/desk-booking     # a git repo with the change on the branch "feature"
```

Open Claude Code in that folder, ask for "a single review with the code-reviewer agent", then score the `summary.json` it writes. One run proves little: reviews vary, so run each version two or three times before you compare them. These cases are small, and a plain review finds nearly all of their bugs too. Use them to catch a reviewer that got worse, and a real change of 20 files or more to see whether one is better.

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

It adds the bug to `<repo>/evals/<branch-or-PR>-escapes.json` and a `miss` lesson to `<repo>/lessons.md`, so the next review checks for it. `--match` is tested against finding titles. Without `--path` it is also tested against release gates, because some bugs only show in the running system. The regex decides whether the bug counts as found, so make it as narrow as the bug.

## Add a real case by hand

1. Pick a past PR whose bugs were found later (a revert, a hotfix, a bug report that names the PR).
2. Write a case file with those bugs (file and line) in `~/.claude/review-reports/<repo>/evals/`, so that private code details stay out of this repo.
3. Run the review on the PR as it was before the fix, then score it.

Ten or twenty real cases, scored per preset, turn "thorough" into a number you can track.
