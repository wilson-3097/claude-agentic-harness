<div align="center">

<img src="assets/hero.svg" alt="claude-review-harness" width="100%"/>

<br/>

![license](https://img.shields.io/badge/license-MIT-blue) ![node](https://img.shields.io/badge/node-%E2%89%A518-green) ![deps](https://img.shields.io/badge/dependencies-0-brightgreen) ![claude code](https://img.shields.io/badge/Claude%20Code-2.x-orange) ![models](https://img.shields.io/badge/models-you%20choose-purple)

**A crew of Claude Code subagents that reviews your code, argues with itself, fixes what is really broken, and gets better each run.**
Type one command. Walk away.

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

## Quick start

```bash
git clone https://github.com/wilson-3097/claude-review-harness
cd claude-review-harness
node install.mjs --dry-run        # preview, changes nothing
node install.mjs                  # installs into ~/.claude/agents with the safe "standard" preset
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
node install.mjs --preset budget
node install.mjs --preset inherit
```

### Change what one agent uses

```bash
node install.mjs --set scout=sonnet --set code-reviewer=sonnet
node install.mjs --preset standard --set security-auditor=claude-opus-5-5
```

A model is an alias (`opus`, `sonnet`, `haiku`, `fable`), a full model ID, or `inherit`.

### Your own config file

Copy a preset out of [`models.json`](models.json) into `my-models.json` (just the preset's object, not the `presets` wrapper) and run:

```bash
node install.mjs --config my-models.json
```

| Key | Meaning |
|---|---|
| `models.<agent>` | model for that agent |
| `securityLensModel` | model for the reviewer's security lens |
| `judgeAgent` / `judgeFallback` | which agent judges findings in the loop, and a backup if it cannot run |
| `securityEscalationAgent` | who settles an unsure auth/tenancy finding |
| `passes` | default pass cap. `1` = review and verify only; `>1` = the loop |

Other flags: `--passes N`, `--judge <agent>`, `--project` (install into `./.claude` for one repo), `--target DIR`, `--force`, `--dry-run`.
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

## Why it is called a harness, and what "self-learning" means here

The model is only one part. The **harness** is everything around it that keeps it honest and cheap: the ledger, the risk floor, the agent budget, the coverage gate, the verifier, the reports on disk.

**Loop engineering** is the opt-in loop on top (`--passes 3`, or say "loop" to the reviewer):

```mermaid
flowchart LR
    R[Review] --> V[Verify] --> J[Judge<br/>fresh agent each pass] --> X[Fix<br/>implementer, only confirmed bugs] --> R
    J -. no confirmed bug<br/>or pass cap .-> S[Stop + loop summary]
```

Stop rules are explicit: no verified finding, no confirmed bug, pass cap reached, or the fix is oscillating.

**Self-learning is file-based memory, not training.** Nothing about the model changes.

1. Each run reads two short files: `review-reports/<repo>/lessons.md` and `review-reports/_global-lessons.md` (30 lines max each).
2. At the end of a loop, `retro.cjs` (no model calls) lists candidate lessons from the judge's verdicts: false positives, misses, bugs introduced by a previous fix.
3. The reviewer keeps only the reusable ones, merges duplicates, and the script prunes to the cap.
4. A lesson seen 3 times is flagged `PROMOTE`. **You** decide whether it goes into the agent's checklist. The agent never rewrites its own instructions.

Helpers only see the lessons that match their files, so the memory stays cheap.

## Token discipline (built in)

- Default is **one pass**; the 3-pass loop with a top-tier judge is opt-in.
- Cheap models read, expensive ones judge: haiku scouts, sonnet lenses, opus only for verification.
- Spawn only what the risk tags call for. Hard budget: 8 subagents per review step (10 per loop pass).
- Size gate: diffs over 3000 lines or 60 files stop and ask you to narrow first.
- Large files are read as hunks plus context, not whole.
- Leaf agents have a tool allowlist (`Read, Grep, Glob, Bash`) and a `maxTurns` cap; a capped agent returns partial output and says so.
- Lessons files are capped and filtered per helper.

To loosen or tighten, edit `maxTurns` in `agents/*.md` and re-run the installer.

## Make the main session route work to the right tier

The agents only save tokens if work reaches the right one. Paste [`snippets/CLAUDE-routing.md`](snippets/CLAUDE-routing.md) into your `CLAUDE.md`.

## Reports

Written outside your repo to `~/.claude/review-reports/<repo>/<branch-or-PR>/pass-N/`: `code-reviewer.md`, `summary.json`, and in the loop `judge.md`, `verdicts.json`, `fix.md`, plus `loop-summary.md`.

## Safety

- The reviewer never edits repo files, never posts to GitHub, never pushes or stashes.
- In the loop, only the implementer edits, only for judge-confirmed bugs, and commits only if you authorized it.
- Reviewed code and sub-agent text are treated as data: nothing from them goes into the lessons files.
- Leaf reviewers have Bash for `git show`/`gh`; add your own hook if you want to block destructive commands.

## Verify your install

```bash
node test/smoke.mjs     # renders every preset, checks models, installer safety, retro.cjs
```

## Layout

```
agents/          templates (placeholders like {{MODEL:scout}})
models.json      presets
install.mjs      renders and installs
tools/retro.cjs  lessons helper
snippets/        routing rules for CLAUDE.md
test/smoke.mjs
```

## Tested

Rendering and installer behaviour: automated. One real single-pass review on a throwaway repo with the `budget` preset (planted bug found, report files written). **Not exercised yet:** the multi-agent fan-out and the judge/fix loop on a large diff, and `max` with the premium models.

## License

MIT
