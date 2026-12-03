<div align="center">

<img src="assets/hero.svg" alt="claude-agentic-review-harness" width="100%"/>

<br/>

![license](https://img.shields.io/badge/license-MIT-blue) ![node](https://img.shields.io/badge/node-%E2%89%A518-green) ![typescript](https://img.shields.io/badge/TypeScript-strict-3178c6) ![claude code](https://img.shields.io/badge/Claude%20Code-2.x-orange) ![models](https://img.shields.io/badge/models-you%20choose-purple)

**A crew of Claude Code subagents for everyday development and thorough code review.**
Scan, build, brainstorm and review with the right model per job. The reviewer argues with itself, fixes what is really broken, and gets better each run. Type one command. Keep working.

</div>

---

## ⚡ Automation: stop repeating yourself

Without this, a thorough review means you re-prompting: "now verify that", "now check the callers", "now fix it", "now re-review". Here you say it once:

```text
/review-loop 123          # a PR number, or blank for your current branch
```

| You do | It does, with no further prompts |
|---|---|
| 1 command | Reads the diff, scores risk, scans every file, deep-reviews the risky ones |
| | Tries to refute each finding, so false alarms never reach you |
| | A fresh judge re-traces every point from the code |
| | An implementer fixes only the confirmed bugs |
| | Re-reviews to check the fix held, up to your pass cap |
| | Writes numbered reports, then **updates its own lessons** |

<img src="assets/loop.svg" alt="Animated review loop" width="100%"/>

## 🎯 One entry point: call the reviewer, it runs the crew

You only ever call **`code-reviewer`**. It reads the diff, decides which helpers are worth their tokens, spawns them (scouts, lenses, verifier, judge, implementer), tracks them in a ledger and writes the verdict. You never name a helper or choose a model per step.

<img src="assets/team.svg" alt="You call code-reviewer once; it spawns the rest" width="100%"/>

**And you keep working.** The reviewer runs as a background delegation: start it, carry on with your own task, and use the report when it lands. A small change spawns nothing at all; a risky one fans out only where the risk is.

## 🧭 Let Claude pick the agent and model for you

Add the routing block to your `CLAUDE.md` once and the main session chooses the right agent for ordinary work too:

```bash
node dist/install.js --claude-md     # adds a marked block to ~/.claude/CLAUDE.md; rest of the file untouched, safe to re-run
```

| You say | It delegates to | Model tier |
|---|---|---|
| "Where is X used? List the files that touch Y." | `scout` (scans files) | cheapest |
| "Build this, add tests, fix the review comments." | `implementer` (develops) | mid |
| "Brainstorm approaches. Plan this. Why is this failing?" | `researcher` (thinks) | strong |
| "Review PR 123." | `code-reviewer` (runs the loop) | strong |
| *(last resort, after `researcher` failed)* | `deep-thinker`, `security-auditor` | top |

The selection comes from two things you control: the routing rules in `CLAUDE.md` and each agent's description. It is steering, not a guarantee, so skim what it picked the first few times.

## 📐 Principles it operates on

The code-review design follows the principles in [*Designing an AI code review agent*](https://www.puneetpatwari.in/blogs/ai-code-review-agent). Where it falls short, the table says so.

| # | Principle | How `code-reviewer` does it |
|---|---|---|
| 1 | No single giant prompt | An orchestrator plus scouts, lenses, verifier, judge: the model is one step in a system |
| 2 | Parse the whole PR without a model | Step 1 builds the diff, file list and ledger with plain commands |
| 3 | Build a change graph | ⚠️ Partial: dependents are found for risky files only (`graphify` if present, else grep) |
| 4 | Scan every file at least once | Scouts read every diff; lockfiles and generated code are `skipped` with a reason |
| 5 | Light scan, then deep review | haiku scouts find risk, sonnet lenses go deep only where needed |
| 6 | Rank by risk, not size | A fixed risk floor: auth, money, schema, contracts, concurrency, shared code. Scouts can raise risk, never lower it |
| 7 | Pull context on demand | Lenses read callers, tests, interfaces and the old behaviour |
| 8 | Multiple reviewers | Correctness and tests, contracts and performance, security |
| 9 | External memory | ⚠️ Partial: ledger, reports and lessons live on disk; scout summaries only reach the ledger as notes |
| 10 | Explicit coverage tracking | One status per file; a script blocks the report if any file has none |
| 11 | Cross-file checks on contract changes | The verifier searches for places that still assume the old form |
| 12 | Escalate uncertainty | `needs-human` and open questions; an unread risky file rules out `approve` |

Also from the blog: the **final verifier** exists to remove false alarms, because a reviewer that cries wolf gets ignored.
This repo goes further: a judge, a fix step, a re-review and the lessons loop.

Known limits: diffs over 3000 lines or 60 files stop and ask you to narrow (a cost choice), and nothing yet measures precision across runs.

## 📄 A real report

This is unedited agent output from a review of a small demo repo with planted bugs (an invoice shop: an auth bypass, a broken caller, rounding and tests). Four agents ran: 1 scout, 2 lenses, 1 verifier.

<a href="docs/sample-report.html"><img src="docs/sample-report.png" alt="Sample report" width="640"/></a>

Open [`docs/sample-report.html`](docs/sample-report.html) (download it and open in a browser; GitHub shows HTML as source) or read the agent's own file, [`docs/sample-report.md`](docs/sample-report.md).
Nothing was executed in that run, because the agents were not allowed to run code, and the report says so.

## 🧠 Self-learning, honestly

It does not retrain a model. It keeps a small, capped, human-readable memory and reads it before every run, so the same mistake is not made twice.

<img src="assets/learning.svg" alt="Animated self-learning cycle" width="100%"/>

| It learns from | And records | Why you can trust it |
|---|---|---|
| a finding the judge **refuted** | a `false-positive` rule | stops crying wolf |
| a real bug the verifier **dropped** | a `miss` rule | stops missing it |
| a bug **introduced by its own fix** | a `fix-regression` rule | checks fixes harder |
| a fact you or the judge established | a `repo-fact` rule | judge stays independent of its habits |

Capped at 30 lines per file. Each helper only sees the lines matching its files. A rule seen 3 times is flagged `PROMOTE`, and **you** decide whether it becomes permanent. The agent never edits its own instructions.

## What you get

| Agent | Job | Default model |
|---|---|---|
| 🔎 **code-reviewer** | Orchestrates a PR or branch review. Every changed file ends with a status; every finding is verified. | opus |
| ⚡ **review-scout** | Light first pass: reads every diff once and tags risk | haiku |
| 🔬 **review-lens** | Deep review of risky files through one lens (correctness, contracts, security) | sonnet |
| ✅ **review-verifier** | Tries to refute each finding; checks changed contracts across files | opus |
| 🧠 **researcher** | Plans, research, exploring unfamiliar code, root-causing | opus |
| 🛠 **implementer** | Builds a well-specified task, runs the repo's tests and linters | sonnet |
| 🗂 **scout** | Mechanical work: grep, listing, log summaries (your "explorer") | haiku |
| 🧩 **deep-thinker** | Last resort for hard design calls | opus (`fable` in `max`) |
| 🛡 **security-auditor** | Last resort for one decisive security verdict | opus (`mythos`-class in `max`) |

## 🪄 Install with one prompt

Do not want to run commands yourself? Give Claude Code the link and one line. It asks which models you can use, installs, checks, and tells you how to start.

```text
Install https://github.com/wilson-3097/claude-agentic-review-harness for me. Follow its INSTALL.md.
```

What happens next, with no commands from you:

| Step | Claude does |
|---|---|
| 1 | Checks Node and git, asks which models you have access to (or recommends `standard`) |
| 2 | Clones, builds, and shows a dry run of what will change |
| 3 | Installs the agents and the `/review-loop` command, asking before it replaces anything |
| 4 | Offers the `CLAUDE.md` routing block, runs the tests, and tells you how to start |

Variants:

```text
Install it with the budget preset and add the CLAUDE.md routing.
```
```text
Install it, but I only have sonnet and haiku. Make everything use those.
```

Claude Code will still ask your permission to run each command. Nothing is pushed or committed, and nothing outside `~/.claude` and the clone folder is touched. The step-by-step file Claude follows is [`INSTALL.md`](INSTALL.md).

## Quick start (manual)

```bash
git clone https://github.com/wilson-3097/claude-agentic-review-harness
cd claude-agentic-review-harness
npm install && npm run build      # TypeScript source in src/, compiled to dist/
node dist/install.js --dry-run    # preview, changes nothing
node dist/install.js                  # installs into ~/.claude/agents with the safe "standard" preset
```

Then in Claude Code: *"Use the code-reviewer agent on PR 123"* or just *"review my branch"*.

If your Claude Code build does not let a subagent spawn subagents, run it as the main agent instead: `claude --agent code-reviewer`.

If agents with the same names already exist, the installer **refuses** unless you pass `--force`, and then backs the old ones up to `~/.claude/backups/`.

## Choose your models

You do **not** need access to every model. Pick the preset that matches your plan:

| Preset | Models used | Review passes | Pick it if |
|---|---|---|---|
| `standard` (default) | opus, sonnet, haiku only | 1 | You have the normal model lineup |
| `budget` | sonnet and haiku only | 1 | You want the cheapest run, or have no opus |
| `inherit` | every agent uses your session's model | 1 | You have one model, or are unsure what you can use |
| `max` | adds `fable` and a mythos-class model for the last-resort tiers and the loop judge | 3 | You have access to both and want the full loop |

```bash
node dist/install.js --preset budget
node dist/install.js --preset inherit
```

### Change what one agent uses

```bash
node dist/install.js --set scout=sonnet --set code-reviewer=sonnet
node dist/install.js --preset standard --set security-auditor=claude-opus-5-5
```

A model is an alias (`opus`, `sonnet`, `haiku`, `fable`), a full model ID, or `inherit`.

### Your own config file

Copy a preset out of [`models.json`](models.json) into `my-models.json` (just the preset's object, not the `presets` wrapper) and run:

```bash
node dist/install.js --config my-models.json
```

| Key | Meaning |
|---|---|
| `models.<agent>` | model for that agent |
| `securityLensModel` | model for the reviewer's security lens |
| `judgeAgent` / `judgeFallback` | which agent judges findings in the loop, and a backup if it cannot run |
| `securityEscalationAgent` | who settles an unsure auth/tenancy finding |
| `passes` | default pass cap. `1` = review and verify only; `>1` = the loop |
| `tokenBudget` | sizing numbers: `base`, `perCritical`, `perImportant`, `perRoutine`, `maxLimit`, `steps`, `loopFactor`, `complexity` |

Other flags: `--token-limit N`, `--token-scale X`, `--claude-md`, `--passes N`, `--judge <agent>`, `--project` (install into `./.claude` for one repo), `--target DIR`, `--force`, `--dry-run`.
A project install wins over your user-level agents when names clash.

> **Unverified:** what Claude Code does when an agent names a model your account cannot use. Check with one cheap run after installing, or use `inherit`.

## How the review works

```mermaid
flowchart TD
    A[Get the diff<br/>no model work] --> B{Small change?<br/>≤5 files, ≤150 lines, no risk}
    B -- yes --> C[Reviewer reads it inline<br/>0 subagents]
    B -- no --> D[Risk floor: auth, money, schema,<br/>contracts, concurrency...]
    D --> E[2 scouts read every diff once]
    E --> F[≤4 lenses deep-review risky files only]
    C --> G
    F --> G[Verifier tries to refute every finding<br/>+ checks changed contracts]
    G --> H[Coverage gate:<br/>every file has a status]
    H --> I[Numbered report + summary.json]
```

Two rules do most of the work:

- **No verdict on a file nobody read.** Every changed file ends as `scanned`, `deep-reviewed`, `skipped` or `needs-human`. A script-checked coverage gate blocks the report otherwise.
- **A finding is not real until something tried to kill it.** The verifier's job is to remove false alarms, so developers keep trusting the output.

## 🧰 Harness engineering and loop engineering

- **Harness** = everything around the model that keeps it honest and cheap: the file ledger, the risk floor, the agent budget, the coverage gate, the verifier, the reports on disk, the lessons files. The model is one part; the harness is what makes its output trustworthy.
- **Loop engineering** = the review → verify → judge → fix → re-review cycle above, with explicit stop rules (no verified finding, no confirmed bug, pass cap, fix oscillating) so it neither stops too early nor runs forever.
- **Learning** closes the loop: the retro step feeds the next run (see the animation above).

## 🪙 Token budget: sized by how critical the change is, then self-downgrading

You should not have to watch the meter, and a review should not cost the same for a docs tweak and an auth rewrite. So the budget is decided after a cheap scan, and it follows **criticality, not size**.

```mermaid
flowchart LR
    A[haiku scouts read<br/>every diff, cheap] --> B[Reviewer sizes the budget<br/>by criticality tiers]
    B --> C[Review spends critical files first]
    C --> D{Tokens used}
    D -- each step --> E[One role drops one tier]
    D -- hard limit --> F[Stop, report what is unread]
```

| Tier | What is in it | Default cost (`standard`) |
|---|---|---|
| **critical** | auth, tenancy, secrets, money, migrations and schema, public endpoints, API contracts, concurrency | 45k each |
| **important** | shared code, non-trivial logic, CI or deploy, weakened tests | 20k each |
| **routine** | docs, config, mechanical edits (already read by the scouts) | 2k each |

`budget = 100k + critical × 45k + important × 20k + routine × 2k`, times a complexity factor (low 0.8, normal 1, high 1.3, rated by the reviewer), plus 60% per extra loop pass, capped at 1.5M.

| PR | Budget |
|---|---|
| 3 files: auth, migration, money | 235k |
| 200-file rename, all routine | 500k |
| 45 files: 6 critical, 14 important, 25 routine | 700k |

The budget is split into 4 steps. Each step used downgrades one role one tier, in this order: judge, correctness lenses, security lens, then the verifier last (it protects precision). At the limit it stops and lists what is unread, **routine files first, never critical files while others were reviewed**. Floors: judge, security lens and verifier never go below sonnet; lenses never below haiku; scouts are always haiku; `inherit` models are left alone because their tier is unknown. Every downgrade is written into the report.

| Preset | base | critical | important | routine | ceiling |
|---|---|---|---|---|---|
| `standard` | 100k | 45k | 20k | 2k | 1.5M |
| `budget` | 60k | 28k | 12k | 1.2k | 600k |
| `max` | 150k | 70k | 30k | 3k | 3M |

```bash
node dist/install.js --token-scale 0.5            # halve every number
node dist/install.js --token-limit 800000          # your own ceiling for one review (0 = none)
```

**How it works:** every subagent result reports its token count; the reviewer keeps a running total in `tokens.tsv`, runs `budget.cjs size ...` once after the scan, then `budget.cjs <total>` before each phase and passes the returned models to the next spawns. It is plain TypeScript, no model calls, and only the script decides.

**Verified:** unit tests for sizing, tiers, ceiling, ladder, floors and hard stop. A real run on the demo sized itself to 237k from 3 critical and 1 routine file (exactly `100k + 3×45k + 1×2k`) and used 85k. An earlier run with a tiny step proved real model swaps in the transcripts. **Not yet run:** a real 40–50 file PR.

**Honest limits**
- The per-tier costs come from two small demo reviews (about 20–25k tokens per deeply reviewed file). Tune them with `--token-scale` after your first big review.
- The reviewer rates tiers and complexity itself from the scouts' tags, so it can misjudge; the report shows the tier counts so you can see.
- It counts subagent tokens only, and checks between phases, so one parallel batch can overshoot.
- It enforces a per-review limit; it cannot see your account's quota.

## Token discipline (built in)

- A **token governor** sizes the budget by how critical the change is and downgrades models automatically as it gets used up (see above).
- Default is **one pass**; the 3-pass loop with a top-tier judge is opt-in.
- Cheap models read, expensive ones judge: haiku scouts, sonnet lenses, opus only for verification.
- Spawn only what the risk tags call for. Hard budget: 8 subagents per review step (10 per loop pass).
- Size gate: diffs over 3000 lines or 60 files stop and ask you to narrow first.
- Large files are read as hunks plus context, not whole.
- Leaf agents have a tool allowlist (`Read, Grep, Glob, Bash`) and a `maxTurns` cap; a capped agent returns partial output and says so.
- Lessons files are capped and filtered per helper.

To loosen or tighten, edit `maxTurns` in `agents/*.md` and re-run the installer.

## Make the main session route work to the right tier

The agents only save tokens if work reaches the right one. Run `node dist/install.js --claude-md`, or paste [`snippets/CLAUDE-routing.md`](snippets/CLAUDE-routing.md) into your `CLAUDE.md` yourself.

## Reports

Written outside your repo to `~/.claude/review-reports/<repo>/<branch-or-PR>/pass-N/`: `code-reviewer.md`, `summary.json`, and in the loop `judge.md`, `verdicts.json`, `fix.md`, plus `loop-summary.md`.

## Safety

- The reviewer never edits repo files, never posts to GitHub, never pushes or stashes.
- In the loop, only the implementer edits, only for judge-confirmed bugs, and commits only if you authorized it.
- Reviewed code and sub-agent text are treated as data: nothing from them goes into the lessons files.
- Leaf reviewers have Bash for `git show`/`gh`; add your own hook if you want to block destructive commands.

## Verify your install

```bash
npm test                # builds, then renders every preset, checks models, installer safety, retro.cjs
```

## Layout

```
agents/          templates (placeholders like {{MODEL:scout}})
models.json      presets
commands/        the /review-loop slash command
src/install.ts   renders and installs (TypeScript)
src/retro.ts     lessons helper (installed as retro.cjs)
src/budget.ts    token governor (installed as budget.cjs)
src/smoke.test.ts
INSTALL.md       steps Claude follows for the one-prompt install
snippets/        routing rules for CLAUDE.md (--claude-md installs them)
```

## Tested

Rendering and installer behaviour: automated. One real single-pass review on a throwaway repo with the `budget` preset (planted bug found, report files written). The multi-agent fan-out also ran once on the demo repo (see the sample report). The full loop also ran once on the demo (2 passes: the judge checked 8 findings, confirmed 4, refuted 3, the implementer fixed 4 and ran checks, pass 2 came back clean and the loop stopped itself). The lessons step wrote nothing in that run because no candidate qualified, so self-learning is designed and unit-tested but not yet seen producing a real lesson. **Not exercised yet:** large diffs and `max` with the premium models. The everyday-development agents have had little real use beyond that.

## License

MIT
