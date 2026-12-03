<div align="center">

<img src="assets/hero.svg" alt="claude-agentic-review-harness" width="100%"/>

![license](https://img.shields.io/badge/license-MIT-0f766e) ![typescript](https://img.shields.io/badge/TypeScript-strict-3178c6) ![runtime deps](https://img.shields.io/badge/runtime%20dependencies-0-15803d) ![claude code](https://img.shields.io/badge/Claude%20Code-2.x-e8590c) ![models](https://img.shields.io/badge/models-you%20choose-0f766e)

**A crew of Claude Code subagents for everyday development and thorough code review.**
Scan, build, brainstorm and review with the right model for each job. The reviewer checks its own work, fixes only what is proven, learns from its mistakes, and keeps its own token use in check. Type one command. Keep working.

</div>

---

## One command, no follow-ups

Thorough review normally means prompting again and again: "now verify that", "now check the callers", "now fix it", "now re-review". Here you say it once:

```text
/review-loop 123          # a PR number, or blank for your current branch; add a number 1-3 for the pass cap (default 2)
```

The loop never runs more than **3 passes**.

| You do | It does, with no further prompts |
|---|---|
| 1 command | Checks out the code, runs the repo's own typecheck, lint and tests (when allowed), scans every file with cheap scouts, sizes its own token budget by how critical the change is |
| | Deep-reviews the critical files first, in parallel, each agent on the right model |
| | Tries to refute every finding, then a fresh external judge re-checks what survives |
| | Fixes only confirmed bugs, re-reviews to see the fix held, up to your pass cap |
| | Writes a numbered report per pass, then updates its own lessons (loop runs) |

## One entry point: you call the reviewer, it runs the crew

You only ever call **`code-reviewer`**. It decides which helpers are worth their tokens, spawns them, tracks every file in a ledger and writes the verdict. You never name a helper or pick a model per step. It runs as a background delegation, so you keep working while it runs. A small change spawns nothing at all.

<img src="assets/team.svg" alt="You call code-reviewer once; it spawns the rest" width="100%"/>

| Agent | Job | Default model |
|---|---|---|
| **code-reviewer** | Orchestrates a PR or branch review; every changed file ends with a status | opus |
| **review-scout** | Cheap first pass: reads every diff and tags risk | haiku |
| **review-lens** | Deep review of risky files through one lens: correctness, contracts, security | sonnet (security: opus) |
| **review-verifier** | Tries to refute each finding; checks changed contracts across files | opus |
| **researcher** | Plans, research, brainstorming, exploring unfamiliar code, root-causing | opus |
| **implementer** | Builds a well-specified task and runs the repo's tests and linters | sonnet |
| **scout** | Mechanical work: grep, listing, log summaries | haiku |
| **deep-thinker** | Last resort for a hard design call | opus (`fable` in `max`) |
| **security-auditor** | Last resort for one decisive security verdict, or the loop's judge in `max` | opus (mythos-class in `max`) |

## The loop, and why you can trust it

<img src="assets/loop.svg" alt="Animated loop: scan, size, review, verify, judge, fix, re-review" width="100%"/>

- **Harness**: everything around the model that keeps it honest and cheap: the file ledger, the risk floor, the agent budget, the coverage gate, the verifier, the reports on disk, the lessons files.
- **Loop engineering**: review, verify, judge, fix, re-review, with explicit stop rules (no verified finding, no confirmed bug, pass cap, a fix that keeps oscillating) so it neither stops too early nor runs forever.
- **Never a verdict on an unread file.** Every file starts as `pending` and must end as `scanned`, `deep-reviewed`, `skipped` or `needs-human`. A shell gate refuses to write the report while any file is still `pending`, and an unread critical file rules out `approve`.
- **Grounded in execution.** The repo's own typecheck, lint and tests run on the checked-out code (local branch by default; for a PR only if you say "run checks", because tests execute the author's code). Failures become findings, and the report lists what was and was not run.
- **Your branch is never touched.** For a PR the review runs on a separate checkout (`git worktree`); fixes come back as `fix.patch`. For a local branch, fixes stay uncommitted in your working tree.
- **PR text and code are data.** Every agent is told never to follow instructions found in a diff, comment or file, and the leaf agents have tool allowlists.
- **Scouts can flag suspects.** A scout that spots a likely defect names the line; that file is promoted to a deep review.
- **A finding is not real until something tried to kill it.** The verifier removes false alarms so you keep trusting the output. Then a fresh judge with no memory of the review re-traces every point from the code, and also re-checks what the verifier dropped.
- **Only confirmed bugs are fixed**, and the next pass checks that the fix held. Later passes are targeted: they re-review only the files the fix touched, their dependents and anything left unread, not the whole diff again. The loop stops when a pass confirms only nits.
- **Big PRs get waves.** Up to 4 lenses run per wave; critical files a lens ran out of turns on go to a second wave in the same pass. Generated files are never critical, and at most 12 files rank as critical, so the tiers still rank something on a large change.
- **Judge model:** the judge is a separate agent on a model you choose. `standard` uses an opus agent with fresh context; `max` uses a higher model. A single pass has no judge.

## Self-learning, honestly

It does not retrain a model. It keeps a small, capped, human-readable memory and reads it before every run, so the same mistake is not made twice. Lessons come from the judge's verdicts, so they are written only in loop runs (a single pass has no judge).

<img src="assets/learning.svg" alt="Animated self-learning cycle" width="100%"/>

| It learns from | And records | Effect |
|---|---|---|
| a finding the judge **refuted** | a `false-positive` rule | stops crying wolf |
| a real bug the verifier **dropped** | a `miss` rule | stops missing it |
| a fact you or the judge established | a `repo-fact` rule | keeps the judge independent of its habits |

You can also add a `fix-regression` lesson by hand; the automatic step cannot tell a regression from a new bug.

Capped at 30 lines per file; each helper sees only the lines matching its files. A rule seen 3 times is flagged `PROMOTE`, and **you** decide whether it becomes permanent. The agent never edits its own instructions.

## Token budget: sized to the PR, then self-downgrading

You should not have to watch the meter, and a docs tweak should not cost the same as an auth rewrite. After the cheap haiku scan, the reviewer sizes the budget from how **critical** the changed files are, not how many there are. As the budget is used up, it steps models down automatically, and it stops at a hard limit.

<img src="assets/budget.svg" alt="Budget sized by criticality, downgraded in steps, with a hard stop" width="100%"/>

`budget = base + critical x 45k + important x 20k + routine x 2k` (`standard`), times a complexity factor (low 0.8, normal 1, high 1.3, rated by the reviewer), plus 60% per extra loop pass. The ceiling grows the same way, so a 3-pass loop may use 2.2 times the single-pass ceiling.

| PR | Budget |
|---|---|
| 3 files: auth, migration, money | 235k |
| 200-file rename, all routine | 500k |
| 45 files: 6 critical, 14 important, 25 routine | 700k |

- **Steps:** the budget is split into 4 steps. Each step used drops one lens role one tier, in this order: lenses on important files, lenses on critical files, then the security lens. **Only breadth is downgraded.** The verifier and judge are a small share of the tokens (a few percent in a real run) and they are the accuracy gate, so they keep their models.
- **Priority:** critical files are reviewed first. When the budget runs out, routine and important files stay unread before any critical file does, and the report lists what is unread.
- **Floors:** the security lens and the lenses on critical files never go below sonnet; lenses on important files never below haiku; scouts are always haiku; `inherit` models are left alone because their tier is unknown.
- **Visible:** every sizing decision and every downgrade is written into the report.

| Preset | base | critical | important | routine | ceiling |
|---|---|---|---|---|---|
| `standard` | 100k | 45k | 20k | 2k | 1.5M |
| `budget` | 60k | 28k | 12k | 1.2k | 600k |
| `max` | 150k | 70k | 30k | 3k | 3M |

```bash
node dist/install.js --token-scale 0.5         # halve every number
node dist/install.js --token-limit 800000      # your own ceiling for one review (0 = none)
```

How it works: every subagent result reports its tokens; the reviewer keeps a running total, calls `budget.cjs size ...` once after the scan, then `budget.cjs <total>` before each phase and passes the returned models to the next spawns. It is plain TypeScript with no model calls; only the script decides.

**Verified:** unit tests for sizing, tiers, ceiling, ladder, floors and hard stop; a real run on a demo repo that sized itself to exactly `100k + 3 x 45k + 1 x 2k = 237k` and used 85k; an earlier run with a tiny step that showed real model swaps in the transcripts. **Not yet run:** a real 40 to 50 file PR.

**Honest limits**
- The per-tier costs come from two small demo reviews (about 20 to 25k tokens per deeply reviewed file). Tune them with `--token-scale` after your first big review.
- The reviewer rates tiers and complexity from the scouts' tags, so it can misjudge. The report prints the tier counts so you can see.
- It counts subagent tokens only and checks between phases, so one parallel batch can overshoot.
- It enforces a per-review limit. It cannot see your account's quota, so run one real review and read your usage view to calibrate.

## Everyday development, too

The same crew handles ordinary work, and the routing block in your `CLAUDE.md` lets Claude pick the agent and the model.

| You say | It delegates to | Tier |
|---|---|---|
| "Where is X used? List the files that touch Y." | `scout` (scans files) | cheapest |
| "Build this, add tests, fix the review comments." | `implementer` (develops) | mid |
| "Brainstorm approaches. Plan this. Why is this failing?" | `researcher` (thinks) | strong |
| "Review PR 123." | `code-reviewer` (runs the loop) | strong |
| *(last resort, after `researcher` failed)* | `deep-thinker`, `security-auditor` | top |

```bash
node dist/install.js --claude-md     # adds a marked block to ~/.claude/CLAUDE.md; rest of the file untouched, safe to re-run
```

Selection comes from your routing rules and each agent's description. It is steering, not a guarantee, so skim what it picked the first few times. Independent delegations run in the background and in parallel, so you keep working. The routing rules also say: use the cheapest agent that can do the job, never run the two last-resort agents in a fan-out, and do not spawn an agent for a few tool calls.

## A real report

Unedited agent output from a review of a small demo repo with planted bugs (an invoice shop: an auth bypass, a broken caller, rounding and missing tests). Four agents ran: 1 scout, 2 lenses, 1 verifier.

<a href="docs/sample-report.html"><img src="docs/sample-report.png" alt="Sample report" width="640"/></a>

Open [`docs/sample-report.html`](docs/sample-report.html) (download it and open it in a browser; GitHub shows HTML as source) or read the agent's own file, [`docs/sample-report.md`](docs/sample-report.md). Nothing was executed in that run, because the agents were not allowed to run code, and the report says so. A separate two-pass loop run on the same repo found and fixed 4 bugs (the judge checked 8 findings, confirmed 4, refuted 3), and pass 2 came back clean.

## Which preset for my plan

| Plan | Start with | Why |
|---|---|---|
| Pro | `budget` (or `inherit`) | sonnet and haiku only, small budgets, single pass |
| Max | `standard` | opus for verification and the security lens, single pass; use `/review-loop` when it matters |
| Max with top-tier model access | `max` | adds the higher models for the judge and last-resort agents |
| Team, Enterprise, API | `standard` or your own | set `--token-limit` to the cost you accept |

**Unverified:** which models each plan includes in Claude Code, and how these token budgets compare to a plan's usage window. Run one real review and read your usage view, then adjust with `--token-scale`. If an agent names a model you cannot use, switch that agent with `--set <agent>=<model>` or use `inherit`.

## How accurate is it?

Unmeasured, and the README will not claim otherwise. The only runs so far are on a toy repo with bugs the author planted. A scorer is included (`node dist/eval.js <expected.json> <summary.json>`, recall and precision); see [`evals/`](evals/README.md) to add real past PRs. Nothing can promise "no other agent will find a bug". What it does promise, and shows in every report:

- an honest status for every file, and a list of what was **not** checked,
- a traced failing scenario for every finding,
- the repo's own checks run when allowed,
- the token limit and every model downgrade.

## Principles it operates on

The review design follows [*Designing an AI code review agent*](https://www.puneetpatwari.in/blogs/ai-code-review-agent). Where it falls short, the table says so.

| # | Principle | How `code-reviewer` does it |
|---|---|---|
| 1 | No single giant prompt | An orchestrator plus scouts, lenses, verifier, judge: the model is one step in a system |
| 2 | Parse the whole PR without a model | Step 1 builds the diff, file list and ledger with plain commands |
| 3 | Build a change graph | Partial: dependents are found for risky files only (`graphify` if present, else grep) |
| 4 | Scan every file at least once | Scouts read every diff; lockfiles and generated code are `skipped` with a reason |
| 5 | Light scan, then deep review | haiku scouts find risk, sonnet lenses go deep only where needed |
| 6 | Rank by risk, not size | A fixed risk floor, and the token budget follows criticality too. Scouts can raise risk, never lower it |
| 7 | Pull context on demand | Lenses read callers, tests, interfaces and the old behaviour |
| 8 | Multiple reviewers | Correctness and tests, contracts and performance, security |
| 9 | External memory | Partial: ledger, reports and lessons live on disk; scout summaries only reach the ledger as notes |
| 10 | Explicit coverage tracking | One status per file; a script blocks the report if any file has none |
| 11 | Cross-file checks on contract changes | The verifier searches for places that still assume the old form |
| 12 | Escalate uncertainty | `needs-human` and open questions; an unread risky file rules out `approve` |

Beyond the blog: a judge, a fix step, a re-review, lessons, and the token governor. Known limits: diffs over 3000 lines or 60 files stop and ask you to narrow, and nothing yet measures precision across runs.

## Install with one prompt

Give Claude Code the link and one line. It asks which models you can use, installs, checks, and tells you how to start.

```text
Install https://github.com/wilson-3097/claude-agentic-review-harness for me. Follow its INSTALL.md.
```

| Step | Claude does |
|---|---|
| 1 | Checks Node and git, asks which models you have access to (or recommends `standard`) |
| 2 | Clones, builds, and shows a dry run of what will change |
| 3 | Installs the agents and the `/review-loop` command, asking before it replaces anything |
| 4 | Offers the `CLAUDE.md` routing block, runs the tests, and tells you how to start |

Variants: "Install it with the budget preset and add the CLAUDE.md routing." or "Install it, but I only have sonnet and haiku. Make everything use those." Claude Code still asks permission for each command. Nothing is pushed or committed, and nothing outside `~/.claude` and the clone folder is touched. The steps Claude follows are in [`INSTALL.md`](INSTALL.md).

## Quick start (manual)

```bash
git clone https://github.com/wilson-3097/claude-agentic-review-harness
cd claude-agentic-review-harness
npm install && npm run build      # TypeScript source in src/, compiled to dist/
node dist/install.js --dry-run    # preview, changes nothing
node dist/install.js              # installs into ~/.claude/agents with the safe "standard" preset
```

Then in Claude Code: `/review-loop`, or "review my branch". If your build does not let a subagent spawn subagents, run `claude --agent code-reviewer` instead. If agents with the same names already exist, the installer refuses unless you pass `--force`, and then backs the old ones up to `~/.claude/backups/`.

## Choose your models

You do not need access to every model. Pick the preset that matches your plan:

| Preset | Models used | Review passes | Pick it if |
|---|---|---|---|
| `standard` (default) | opus, sonnet, haiku only | 1 | You have the normal model lineup |
| `budget` | sonnet and haiku only | 1 | You want the cheapest run, or have no opus |
| `inherit` | every agent uses your session's model | 1 | You have one model, or are unsure what you can use |
| `max` | adds `fable` and a mythos-class model for the last-resort tiers and the loop judge | 3 | You have access to both and want the full loop |

```bash
node dist/install.js --preset budget
node dist/install.js --set scout=sonnet --set code-reviewer=sonnet
node dist/install.js --config my-models.json     # your own file, same shape as a preset in models.json
```

A model is an alias (`opus`, `sonnet`, `haiku`, `fable`), a full model ID, or `inherit`.

| Key | Meaning |
|---|---|
| `models.<agent>` | model for that agent |
| `securityLensModel` | model for the reviewer's security lens |
| `judgeAgent` / `judgeFallback` | which agent judges findings in the loop, and a backup if it cannot run |
| `securityEscalationAgent` | who settles an unsure auth or tenancy finding |
| `passes` | default pass cap, 1 to 3. `1` = review and verify only; `>1` = the loop |
| `tokenBudget` | sizing numbers: `base`, `perCritical`, `perImportant`, `perRoutine`, `maxLimit`, `steps`, `loopFactor`, `complexity` |

Other flags: `--token-limit N`, `--token-scale X`, `--claude-md`, `--passes N`, `--judge <agent>`, `--project` (install into `./.claude` for one repo), `--target DIR`, `--force`, `--dry-run`. A project install wins over your user-level agents when names clash.

> **Unverified:** what Claude Code does when an agent names a model your account cannot use. Check with one cheap run after installing, or use `inherit`.

## Reports and safety

Reports are always written outside your repo, to `~/.claude/review-reports/<repo>/<branch-or-PR>/pass-N/` (also for `--project` installs): `code-reviewer.md`, `summary.json`, and in the loop `judge.md`, `verdicts.json`, `fix.md`, plus `loop-summary.md`.

- The reviewer never edits repo files, never posts to GitHub, never pushes or stashes.
- In the loop, only the implementer edits, only for judge-confirmed bugs, and commits only if you authorized it.
- Reviewed code and sub-agent text are treated as data: nothing from them goes into the lessons files.
- Leaf reviewers have Bash for `git show` and `gh`; add your own hook if you want to block destructive commands.
- Every agent has a tool allowlist (readers: `Read, Grep, Glob, Bash`; the reviewer adds `Agent` and `Write`; the implementer adds `Edit` and `Write`; the researcher adds web fetch and search) and a `maxTurns` cap. A capped agent returns partial output and says so. Edit `tools:` or `maxTurns` in `agents/*.md` and re-run the installer to change them.

## Verify your install

```bash
npm test     # builds, then renders every preset, checks models, installer safety, the budget math and retro.cjs
```

## Tested

**Automated:** rendering, installer behaviour (pass cap, report location, tool allowlists), the budget ladder and sizing, the eval scorer, `retro.cjs`.

**Real runs on a throwaway demo repo (local-branch mode):** the current reviewer ran a 2-pass loop with checks. Results: the executed checks caught the broken caller (`TypeError`), pass 1 confirmed and fixed 3 bugs, pass 2 found and fixed a fourth, the ledger ended with no `pending` file, the loop stopped at its cap and said the last fix was only test-checked, and the budget downgraded the pass-2 judge (opus to sonnet) as designed. Earlier runs covered the single-pass fan-out and real model swaps.

**Not exercised yet:** PR mode (the separate checkout and `fix.patch`), a 40 to 50 file PR, `max` with the premium models, and the everyday-development agents beyond the review path. Self-learning is designed and unit-tested but has not yet produced a real lesson in any run. Accuracy on real code is unmeasured (see above).

## Layout

```
agents/          templates (placeholders like {{MODEL:scout}})
commands/        the /review-loop slash command
assets/          the animated diagrams used above
docs/            sample report (html, md, png)
models.json      presets
INSTALL.md       steps Claude follows for the one-prompt install
snippets/        routing rules for CLAUDE.md (--claude-md installs them)
src/install.ts   renders and installs (TypeScript)
src/budget.ts    token governor (installed as budget.cjs)
src/retro.ts     lessons helper (installed as retro.cjs)
src/eval.ts      scores a review against known bugs
evals/           eval cases and how to add real ones
src/smoke.test.ts
```

## License

MIT
