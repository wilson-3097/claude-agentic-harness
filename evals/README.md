# Evals

A review tool is only as good as its measured recall and precision. This folder is where they get measured.

```bash
node dist/eval.js evals/<case>/expected.json <report-folder>/pass-1/summary.json
```

It prints recall (known bugs found), precision (findings that match a known bug), and what was missed or extra. A finding matches when the file name is the same and the line is within 3 (or the expected bug has no line).

## Cases

- `invoice-shop`: 4 bugs planted by the author in a 5-file toy repo (auth bypass, a broken caller, truncating rounding, unrounded tax). **This only proves the plumbing.** A reviewer cannot be judged on bugs its author planted.

## Add a real case

1. Pick a past PR whose bugs were found later (a revert, a hotfix, a bug report that names the PR).
2. Write `expected.json` with those bugs (file and line).
3. Run the review on the PR as it was before the fix, then score it.

Ten or twenty real cases, scored per preset, is what turns "thorough" from a claim into a number. Until then, treat accuracy as unmeasured.
