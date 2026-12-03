# claude-agentic-harness

A crew of Claude Code subagents for everyday development and thorough code review. You call one agent; it scans, reviews, verifies, fixes and re-checks, using the cheapest model that can do each job, and it keeps its own token use in check.

## Install

Requirements: macOS or Linux (the reviewer uses bash), Node 18+, git, Claude Code 2.x. `gh` is optional (used for PRs).

**One prompt.** Paste this into Claude Code; it asks which models you can use, installs, checks, and tells you how to start:

```text
Install https://github.com/wilson-3097/claude-agentic-harness for me. Follow its INSTALL.md.
```

**Or manually:**

```bash
git clone https://github.com/wilson-3097/claude-agentic-harness
cd claude-agentic-harness
npm install && npm run build
node dist/install.js --dry-run        # preview
node dist/install.js --preset standard
```

Pick the preset for your plan (these are starting points, not verified limits):

| Plan | Preset | Models |
|---|---|---|
| Pro | `budget` (or `inherit`) | sonnet, haiku |
| Max | `standard` | opus, sonnet, haiku |
| Max with top-tier access | `max` | adds fable and a mythos-class model; 3-pass loop |
| Unsure, or one model | `inherit` | whatever your session uses |

If an agent names a model you cannot use, change it: `node dist/install.js --set <agent>=<model>`. Existing agents with the same names are never overwritten without `--force` (they are backed up to `~/.claude/backups/`).

## Use

```text
/review-loop 123      # a PR number, or blank for your current branch; add 1-3 for the pass cap (default 2)
```

or ask in plain words: "use the code-reviewer agent on my branch". A single review (no judge, no fix) is the default; the loop is opt-in and never runs more than 3 passes.

<img src="assets/loop.svg" alt="Review loop" width="100%"/>

What one review does:

1. Checks out the code (a PR is reviewed in a separate checkout, so your branch is never touched) and runs the repo's own typecheck, lint and tests on a local branch. For a PR it runs them only if you say "run checks", because tests execute the author's code.
2. Cheap scouts read every file, tag risk and flag suspects. Files are ranked critical, important or routine.
3. Lenses review critical files first, in parallel (correctness, contracts, security).
4. A verifier tries to refute every finding.
5. In the loop: a fresh judge re-checks what survives, only confirmed bugs are fixed (as uncommitted changes, or as `fix.patch` for a PR), and the next pass re-reviews just what the fix touched.
6. Every file ends as `scanned`, `deep-reviewed`, `skipped` or `needs-human`; the report lists what was **not** checked. Reports go to `~/.claude/review-reports/`, never into your repo.

## The agents

You only call `code-reviewer`; it spawns the review agents. The rest are for everyday work, and `--claude-md` adds routing rules so Claude picks the right one.

| Agent | Job | `standard` model |
|---|---|---|
| `code-reviewer` | orchestrates a review | opus |
| `review-scout`, `review-lens`, `review-verifier` | scan, deep review, refute (used by the reviewer) | haiku, sonnet, opus |
| `scout` | find files, grep, summarise logs | haiku |
| `implementer` | build a defined task, run tests | sonnet |
| `researcher` | brainstorm, plan, research, root-cause | opus |
| `deep-thinker`, `security-auditor` | last resort for a hard design call or one security verdict | opus (higher in `max`) |

```bash
node dist/install.js --claude-md      # adds a marked routing block to ~/.claude/CLAUDE.md; safe to re-run
```

Routing is steering, not a guarantee: skim what it picked at first.

## Cost control

The reviewer sizes a token budget after the cheap scan, from how **critical** the changed files are rather than how many there are. As the budget is used up it steps the lenses down one model tier at a time, and it stops at a hard limit and lists what is unread. The verifier and judge are never downgraded: they are a small share of the tokens and the accuracy gate. A 3-pass loop on a very large PR can use over a million subagent tokens, so set a ceiling if you care:

```bash
node dist/install.js --token-limit 800000   # ceiling for one review (0 = none)
node dist/install.js --token-scale 0.5      # halve every sizing number
```

It counts subagent tokens only, checks between phases (one parallel batch can overshoot), and cannot see your account's quota. Calibrate with one real review and your usage view. Details: [docs/DESIGN.md](docs/DESIGN.md).

## Safety

- The reviewer never edits your files, posts to GitHub, pushes, or touches your branch. Only the implementer edits, only for judge-confirmed bugs, and never commits.
- Diffs, PR text and code are treated as data, never instructions. Every agent has a tool allowlist (edit `tools:` in `agents/*.md` and re-run the installer to change it).
- Nothing leaves your machine except the normal Claude API calls. Reports stay local.

## What is not proven yet

- **Accuracy is unmeasured.** Runs so far: a toy repo with planted bugs, and one large real PR (the review found a plausible blocker and the fixes were judged by a person, but there is no ground truth). There is a scorer and an [`evals/`](evals/README.md) folder for real cases.
- Not exercised: PR mode on a hosted PR from a fork, `max` with the premium models, and self-learning producing a real lesson.
- It cannot promise "no other reviewer will find a bug". It promises an honest per-file status, a traced failing scenario for each finding, and a list of what was not checked.

## Give feedback

Your reviews are the evidence this needs. After a review:

```text
/review-feedback
```

It prints an anonymous block (counts only: no file names, titles, code or repo names). Paste it into a [feedback issue](../../issues/new/choose) and fill in the three judgement lines: real bugs, false alarms, missed bugs.

## More

- [docs/DESIGN.md](docs/DESIGN.md): how the loop, self-learning and budget work, design principles, what was tested.
- [docs/sample-report.html](docs/sample-report.html): a real report from a toy repo (download and open in a browser).
- `node dist/install.js --help` lists every flag. `npm test` verifies the install.

MIT
