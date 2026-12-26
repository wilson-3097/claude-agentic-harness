---
name: verify-checklist
description: Build or update this repo's verification checklist from a change, run each item through the real product, and record a result per item with the version it was seen on. Use when a change to runtime behaviour is about to be called ready to merge or release, and again after it is merged or deployed. Not for docs-only or trivial edits.
argument-hint: "[PR number | blank for the current branch] [build | run | status, default run]"
---

Checklist for: $ARGUMENTS

`build` adds or updates the rows of this change. `run` builds first, then runs them. `status` prints the summary and changes nothing.

The checklist is one file: `~/.claude/review-reports/<repo-name>/checklist.md`. `<repo-name>` is the last part of the `origin` remote URL without `.git` (the folder name only when there is no remote). The file stays on this machine, like the profile. It is a markdown table with this header, one row per item:

`id | change | area | check | how | expected | needs | owner | result | seen on | date | evidence`

- `id`: `F1`, `N1`, `G1` and so on, by area.
- `change`: the branch the item belongs to, plus the PR number once there is one; match on either. On the default branch with no argument, use the change just merged or deployed, and ask me if there are several. Build, run and summarise only the rows of this change.
- `area`: `feature` (what the change adds), `neighbour` (an existing feature that runs code the change touched) or `gate` (a fact about the running system the repo cannot show).
- `how`: the steps, and the main file the item runs.
- `needs`: the account, flag, data or setting the item depends on.
- `owner`: who can run it, when that is not you.
- `result`: `pass`, `pass with note`, `fail`, `fail (pre-existing)`, `blocked` (on what) or `not run` (why).
- `seen on`: the commit or deployed version the result was observed on, with `+uncommitted` when tracked files had uncommitted changes. `seen on`, `date` (the day it was seen) and `evidence` stay empty until the item has run.
- `evidence`: the kind, then what you saw in a few words. The kinds are `live` (done in the product, as its user or caller would), `test` (an automated check) and `read` (code reading only). Never a password, a token or personal data.

**Build** (first run, or when the diff changed):
1. Read the diff against its base, the profile, and the latest review report if there is one.
2. Add a `feature` item for each journey a user or caller takes through the change, riskiest first. Reuse the report's "Try it live" journeys.
3. Add a `neighbour` item for every existing feature that runs code the diff changed, or reads data the change writes. One item per feature, not per file.
4. Add a `gate` item for each open release gate. The state that ships is always a gate: if the change ships switched off, "switched off, live" is an item with an owner, even when tests cover it. For a pull request, "no open review thread" is a gate too: read the threads again just before the summary, because bots often post after the last push.
5. Keep rows that still apply. Never delete a failed row: when it is fixed, note the commit in the row and run it again.

**Run:**
1. A result counts only for the version it was seen on. An item is stale when its code changed since `seen on` (when you cannot tell, it did), and every item is stale once the deployed version changed. Mark a stale item `not run (was <result> on <version>)` and run it again. Results the review loop recorded on the current version stand.
2. Run each item as the user would, in an environment and with data and actions that I or the profile allow. If none is allowed or the product cannot run, mark the items `blocked` with what they need and ask me for it once, at the end. A script or test counts for a `feature` item only if it fails on the code before the change, and for a `neighbour` item only if it fails when that behaviour is broken.
3. Run one item at a time, and write what you saw to the file before you start the next. A result held only in a browser tab or a terminal is lost on reload.
4. Before calling a failure a regression, run two controls: the same item without the change (the base version, or a path that does not run the changed code), and the same item with one thing swapped (another option, the default setting). If it fails without the change, record `fail (pre-existing)` and do not blame the change. The swap shows what the failure depends on: record that too. For an item that fails only sometimes, stop at about ten runs: more add cost, not knowledge.
5. When what you saw has two readings, settle the result by reading the code that produced the value. A printed label may show the configured value, not the one used.
6. Fix nothing here. A failure is a finding: report the item, what you did and what you saw. Say "cause not determined" when the controls do not settle it, and name where the answer is (a log, a table row).
7. If you can read the product's errors or alerts, check those raised in your test window by your test account. Match them by time, count and account, and name them in the summary so that nobody chases them as new.
8. List every record you created or changed while testing.

**Summary** (under 200 words): counts by result and by kind of evidence, each fail with its cause if known, what is blocked and on whom, and what you created. Say "verified" only when every item of this change passed on the current version, gates included, and every `feature` item has `live` evidence. A `pass with note` counts only when the summary states the note. Otherwise say "partly verified" and name what is left. Before a summary goes to other people, have a subagent that sees only the summary and the file check one against the other; if you cannot start one, say the summary is unchecked.
