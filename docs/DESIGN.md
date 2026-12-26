# Design notes

Details behind the README: how the crew, the loop, self-learning and the token budget work, the design principles, and what is and is not verified.

## The crew

You only ever call **`code-reviewer`**. It decides which helpers are worth their tokens, spawns them, tracks every file in a ledger and writes the verdict. You never name a helper or pick a model per step. It runs as a background delegation, so you keep working while it runs. A small change spawns nothing at all.

<img src="../assets/team.svg" alt="You call code-reviewer once; it spawns the rest" width="100%"/>

| Agent | Job | Default model |
|---|---|---|
| **code-reviewer** | Orchestrates a PR or branch review; every changed file ends with a status | opus |
| **review-scout** | Cheap first pass: reads every diff and tags risk | haiku |
| **review-lens** | Deep review of risky files through one lens: correctness, contracts, security, regression and simplicity | sonnet (security: opus) |
| **review-verifier** | Tries to refute each finding; checks changed contracts across files | opus |
| **review-judge** | Independent judge in the loop: re-traces every claim from the code; no web tools | opus (`claude-mythos-5-2` in `max`) |
| **researcher** | Plans, research, brainstorming, exploring unfamiliar code, root-causing | opus |
| **implementer** | Builds a well-specified task and runs the repo's tests and linters | sonnet |
| **scout** | Mechanical work: grep, listing, log summaries | haiku |
| **deep-thinker** | Last resort for a hard design call | opus (`fable` in `max`) |
| **security-auditor** | Last resort for one decisive security verdict | fable in `local.json`; the `max` preset names mythos (needs Cyber Verification Program access) |

## The loop, and why you can trust it

<img src="../assets/loop.svg" alt="Animated loop: scan, size, review, verify, judge, fix, re-review" width="100%"/>

- **Harness**: everything around the model that keeps it honest and cheap: the file ledger, the risk floor, the agent budget, the coverage gate, the verifier, the reports on disk, the lessons files.
- **Loop engineering**: review, verify, judge, fix, re-review, with explicit stop rules (no verified finding, no confirmed bug, pass cap, a fix that keeps oscillating) so it neither stops too early nor runs forever.
- **Never a verdict on an unread file.** Every file starts as `pending` and must end as `scanned`, `deep-reviewed`, `skipped` or `needs-human`. The reviewer runs a shell gate (it is an instruction the agent follows, not a hook) and may not write the report while any file is still `pending`, and an unread critical file rules out `approve`.
- **Grounded in execution.** The repo's own typecheck, lint and tests run on the checked-out code (local branch by default; for a PR only if you say "run checks", because tests execute the author's code). Failures become findings, and the report lists what was and was not run.
- **Your branch is never touched.** The review only reads. A PR runs in a separate checkout (`git worktree`) and fixes come back as `fix.patch`. On a local branch, confirmed fixes are written to the working tree as uncommitted changes, and skipped for any file whose content changed since the current pass began (compared against content hashes taken at the start of every pass).
- **PR text and code are data.** Every agent is told never to follow instructions found in a diff, comment or file, and the leaf agents have tool allowlists.
- **Scouts can flag suspects.** A scout that spots a likely defect names the line; that file is promoted to a deep review.
- **A finding is not real until something tried to kill it.** The verifier removes false alarms so you keep trusting the output. Then a fresh judge with no memory of the review re-traces every point from the code, and also re-checks what the verifier dropped.
- **Only confirmed bugs are fixed**, and the next pass checks that the fix held. Later passes are targeted: they re-review only the files the fix touched, their dependents and anything left unread, not the whole diff again. The loop stops when a pass confirms only nits.
- **Second opinion.** `/review-loop` can run the Superpowers review or `/code-review` first (a subagent cannot call skills) and hand the findings over as `second-opinion: <path>`. They are treated as unverified suspects and must pass the verifier and judge like any other finding.
- **Big PRs get waves.** Up to 4 lenses run per wave; critical files a lens ran out of turns on go to a second wave in the same pass. Generated files are never critical, and at most 12 files rank as critical, so the tiers still rank something on a large change.
- **Judge:** a dedicated `review-judge` agent with no web tools. It still has Bash, so this narrows the exfiltration path rather than closing it; review untrusted code in a container. It never sees the verifier's reasoning or verdicts, only the claims, and decides from the code. Its model is per preset (`standard` opus, `max` mythos-class, `budget` sonnet). In `standard` the verifier and the judge are the same model family, which limits how independent they are; `max` is the stronger setup. A single pass has no judge.

## Self-learning

It does not retrain a model. It keeps a small, capped, human-readable memory and reads it before every run, so the same mistake is not made twice. Lessons come from the judge's verdicts, so they are written only in loop runs (a single pass has no judge).

<img src="../assets/learning.svg" alt="Animated self-learning cycle" width="100%"/>

| It learns from | And records | Effect |
|---|---|---|
| a finding the judge **refuted** | a `false-positive` rule | stops crying wolf |
| a real bug the verifier **dropped** | a `miss` rule | stops missing it |
| a fact you or the judge established | a `repo-fact` rule | keeps the judge independent of its habits |

You can also add a `fix-regression` lesson by hand; the automatic step cannot tell a regression from a new bug. **A lesson never stops a check.** It can only lower a suspect's priority, and `false-positive` lessons are ignored for security, auth and tenancy files and until they have been seen twice, so one wrong refutation cannot hide a real class of bug.

Capped per file to keep every review's reading cost bounded (`budget` 20, `standard` 60, `max` 100 lines; change with `--lessons-cap N`); each helper sees only the lines matching its files. A rule seen 3 times is flagged `PROMOTE`, and **you** decide whether it becomes permanent. The agent never edits its own instructions.

## Token budget: sized to the PR, then self-downgrading

You should not have to watch the meter, and a docs tweak should not cost the same as an auth rewrite. After the cheap haiku scan, the reviewer sizes the budget from how **critical** the changed files are, not how many there are. As the budget is used up, it steps models down automatically, and it stops at a hard limit.

<img src="../assets/budget.svg" alt="Budget sized by criticality, downgraded in steps, with a hard stop" width="100%"/>

`budget = base + critical x 45k + important x 20k + routine x 2k` (`standard`), times a complexity factor (low 0.8, normal 1, high 1.3, rated by the reviewer), plus 60% per extra loop pass. The ceiling grows the same way, so a 3-pass loop may use 2.2 times the single-pass ceiling.

| PR | Budget |
|---|---|
| 3 files: auth, migration, money | 235k |
| 200-file rename, all routine | 500k |
| 45 files: 6 critical, 14 important, 25 routine | 700k |

- **Steps:** the first half of the budget is spent at full strength; the second half is split into 4 steps. Each step used drops one lens role one tier, in this order: lenses on important files, lenses on critical files, then the security lens. **Only breadth is downgraded.** The verifier and judge are the accuracy gate, so they keep their models.
- **Gate share:** in real loops on large branches the verifier, judge and fixer used 40 to 50% of the tokens, and two runs that spent their whole budget on lenses ended with confirmed bugs and no fix. So each pass keeps a share of its budget for them (`gateShare` 0.45 in a loop, `gateShareSingle` 0.3 in a single review, whose gate is the verifier alone). Breadth, meaning scouts and lenses reading files nobody has read yet, stops at the rest; a lens that re-reviews a fix and the closing check count as gate. Unread files are listed as `needs-human` and the next pass, which brings its own share, reads them first. At the hard limit the pass still finishes the gate for what it already raised, up to a quarter over the limit (`gateLeft`), then stops. In the high tier a critical file counts as read only when both the security and the correctness lens have read it.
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
node dist/install.js --token-limit 800000      # your own ceiling for the first pass; extra passes get 60% more each (0 = none)
```

How it works: every subagent result reports its tokens; the reviewer records each one as a row (`label`, `breadth` or `gate`, tokens), calls `budget.cjs size ...` once after the scan, then `budget.cjs check <rows file>` before each phase and passes the returned models to the next spawns. It is plain TypeScript with no model calls; only the script decides.

**Verified:** unit tests for sizing, tiers, ceiling, ladder, floors and hard stop; a real run on a demo repo that sized itself to exactly `100k + 3 x 45k + 1 x 2k = 237k` and used 85k; an earlier run with a tiny step that showed real model swaps in the transcripts. A 66-file change has since run with no hard stop; later loops showed one to two model downgrades.

**Tuning**
- Per-tier costs start at about 20 to 25k tokens per deeply reviewed file. Adjust with `--token-scale` after your first big review.
- The report prints the tier counts the reviewer rated from the scouts' tags.
- The meter counts subagent tokens and checks between phases.
- The limit applies per review. Read your usage view once to calibrate it to your account.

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
| 10 | Explicit coverage tracking | One status per file; a shell check the reviewer runs (an instruction, not a hook) blocks the report if any file has none |
| 11 | Cross-file checks on contract changes | The verifier searches for places that still assume the old form |
| 12 | Escalate uncertainty | `needs-human` and open questions; an unread risky file rules out `approve` |

Beyond the blog: a judge, a fix step, a re-review, lessons, and the token governor. Past 3000 lines or 60 files the reviewer asks you to narrow or confirm; the review loop confirms it for you, and the token budget then decides how many files each pass reads in depth. `eval.js` scores recall, precision and tokens per matched bug for any case you add, with gate flags (`--min-recall`, `--max-false-alarms`) for CI.

## How accurate is it?

Score any case with `node dist/eval.js <expected.json> <summary.json>` (recall and precision); see [`evals/`](../evals/README.md) to add real past PRs, and use `/review-feedback` to send in results. Every report shows:

- a status for every file, and a list of what was **not** read,
- a traced failing scenario for every finding,
- the repo's own checks run when allowed,
- the token limit and every model downgrade.

## Tested

**Automated** (`npm test`): rendering of every preset, installer behaviour (pass cap, report location, tool allowlists, routing.md), the budget sizing and ladder, the feedback block (no paths or titles leak), the eval scorer, `retro.cjs`.

**Real runs:** a single-pass fan-out and a two-pass loop on a toy repo (executed checks caught a broken caller; the loop fixed 4 bugs and stopped at its cap), a token-governor run showing real model swaps, and a 3-pass loop on one large real PR, which exposed and led to these fixes: the downgrade ladder no longer touches the judge or verifier, later passes are targeted, lenses get a second wave when they run out of turns, at most 12 files rank as critical, and the loop ceiling scales with passes.

**Large real run:** a 66-file security change over 8 passes (see the README's Evidence section). It led to batching for the verifier and judge, a closing check on the last fixes, and a wrong-record fix caught by the next pass.

**Self-review:** the harness reviewed its own code over two loops with no token ceiling; about 50 defects were fixed and a final judge confirmed every fix.

## Claude Code features in use

**Agent frontmatter.** Every agent sets `maxTurns`; roles set `effort` to match their tier, and the scouts, which often run on haiku, set none (`medium` for lens and implementer, `high` for code-reviewer, judge, verifier and researcher). `review-scout` and `review-lens` set `omitClaudeMd: true`: the reviewer hands them the repo conventions in their brief, so they do not need your CLAUDE.md. `review-scout`, `review-lens` and `review-verifier` set `disallowedTools: Write, Edit`; the judge sets `disallowedTools: Edit` and keeps `Write` for its report. The installer only replaces `{{...}}` placeholders, so these fields pass through every preset unchanged (covered in `npm test`).

**Fixer isolation.** The fixer stays the plain `implementer` without `isolation: worktree`. The loop already fixes a PR in its own checkout (`$WD/head`) and, for a local branch, must edit the caller's working tree after a content-hash check. A second worktree would split those two paths and break the hash guard.

**Native agent memory (`memory: project`).** Evaluated and not enabled. It writes under the repo's `.claude/agent-memory/`, which puts review notes inside the project, while this harness keeps reports and lessons outside repos. It also adds `Read`, `Write` and `Edit` to the agent, which the reviewer must never have, and loads up to 200 lines into every spawn. The lessons files keep what native memory cannot: a cap per preset (`--lessons-cap`), hit counts, pruning, the `PROMOTE` flag and the eval harvest. Data paths are unchanged.

**Skill.** `/review-loop` is a skill (`skills/review-loop/SKILL.md`) with `disable-model-invocation: true`, so only you start it. It is rendered per install like the agents. It does not use `context: fork` because it needs the arguments and your session. An older `commands/review-loop.md` still works; the installer notes it so you can delete it. `/verify-checklist` (`skills/verify-checklist/SKILL.md`) is rendered the same way and has no such flag, so the model may start it when a change is about to be called ready.

**Plugin.** `plugin/` holds the plugin payload: `agents/` and `skills/` rendered with the `inherit` preset (regenerated by `npm run build`) plus `.claude-plugin/plugin.json`; the repo-level `.claude-plugin/marketplace.json` points to it. Plugin agents ignore `hooks`, `mcpServers` and `permissionMode`; none of this harness's agents use them. The budget governor (`budget.cjs`), the token sizing and `~/.claude/rules/routing.md` (rendered from `snippets/routing.md`; the installer owns it and never edits `CLAUDE.md`) come from `node dist/install.js`.
