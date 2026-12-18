---
description: Print an anonymous metrics block from your latest review, to paste into a feedback issue, and save your per-finding labels locally
---

1. Run `node {{REPORTS_DIR}}/feedback.cjs` and show me its output exactly as printed. Do not add file names, finding titles, code or repo names to it.
2. Run `node {{REPORTS_DIR}}/feedback.cjs findings` (for me only, not for the block) and ask me, finding by finding, whether it was `real` or a `false-alarm`, and whether the review `missed` any real bug (a missed bug gets a new id such as M1).
3. Save each answer with `node {{REPORTS_DIR}}/feedback.cjs label <finding-id> <real|false-alarm|missed>`. This only appends to `{{REPORTS_DIR}}/labels.jsonl` on this machine (run id, finding id, stage, label, date). Send nothing anywhere.
4. Then run `node {{REPORTS_DIR}}/review-precision.cjs` and show me the precision numbers.
