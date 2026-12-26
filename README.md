<p align="center"><img src="assets/hero.svg" alt="claude-agentic-harness: one command, a crew of agents, reviews that check themselves" width="100%"/></p>

<p align="center">
<img alt="plans" src="https://img.shields.io/badge/plans-Pro%20%7C%20Max%20%7C%20any-0f766e"/>
<img alt="loop" src="https://img.shields.io/badge/loop-on%20for%20every%20plan-0f766e"/>
<img alt="passes" src="https://img.shields.io/badge/loop%20cap-3%20passes-c0392b"/>
<img alt="license" src="https://img.shields.io/badge/license-MIT-5a6f68"/>
</p>

# Stop repeating yourself to your AI reviewer

You know the routine. Ask for a review. "Now verify that." "Now check the callers." "Now fix it." "Now re-review." "Did you miss anything?"

**claude-agentic-harness runs that whole conversation for you.** One command starts a loop: it scans, reviews, verifies, fixes, re-reviews, and stops by itself when nothing real is left. Then it remembers what it learned for next time.

<img src="assets/before-after.svg" alt="Before: five follow-up prompts. Now: one command" width="100%"/>

```text
/review-loop 123        # a PR number, or blank for your current branch
```

`/review-loop` is a skill (`skills/review-loop/SKILL.md`), and only you can start it.

`/verify-checklist` is a skill (`skills/verify-checklist/SKILL.md`) that the model can invoke: it keeps one verification checklist per repo (feature, neighbouring features, release gates), with a result per item and the version it was seen on.

The loop is on for **every plan**, Pro included. Plans get token ceilings and models that fit them (Pro: 600k for the first pass). The report always lists what was read and what was not.

## How it is organised

The harness follows Anthropic's own `.claude` layout: one file per agent, a skill folder for the entry workflow, and a plugin that packages both. No giant prompt, no monolithic `CLAUDE.md`.

```text
this repo                              what gets installed (~/.claude, or .claude with --project)
agents/<name>.md      10 agents    ->  agents/<name>.md        model, tools, turn limit, effort
skills/review-loop/SKILL.md        ->  skills/review-loop/SKILL.md   loads only when you invoke it
skills/verify-checklist/SKILL.md   ->  skills/verify-checklist/SKILL.md   one checklist per repo (feature, neighbours, gates), result and version seen per item; model can invoke it
commands/review-feedback.md        ->  commands/review-feedback.md
models.json           presets      ->  rendered into the files (standard, budget, max, inherit)
.claude-plugin/marketplace.json    ->  (plugin route) plugin/ = agents/ + skills/ + .claude-plugin/plugin.json
                                       (budget governor and routing block: installer route only)
```

| Traditional way | This structure |
|---|---|
| One pasted prompt or one big `CLAUDE.md` does every role | One file per role. Each agent sets its own `model`, `tools`, `disallowedTools`, `maxTurns` and `effort` in frontmatter, so you tune or swap one role without touching the rest |
| Review rules sit in always-loaded context | The `review-loop` skill loads only when you invoke it (`disable-model-invocation: true`); the review agents, `scout`, `deep-thinker` and `security-auditor` set `omitClaudeMd`, so they do not load your `CLAUDE.md` |
| Nothing stops the reviewer editing your code | Reviewers are read-only by file: scout, lens and verifier forbid `Write` and `Edit`, the judge forbids `Edit`. Only the `implementer` edits |
| Copy and paste to share it, then drift | Plugin: two commands install agents and skills, one update path |
| One model for everything | Presets in `models.json` are rendered into each file: `standard`, `budget`, `max`, `inherit` |
| Scope is whatever you pasted | User scope (`~/.claude`) or project scope (`--project`) |
| A re-install clobbers your edits | The installer keeps any differing file unless you pass `--force`, and backs it up to `~/.claude/backups/` first |

## What you get

| | |
|---|---|
| **A loop that finishes the job** | Review, verify, judge, fix, re-review. It stops when a pass finds nothing verified, when the judge confirms nothing, or at the pass cap (2 by default, 3 at most). Past that it asks you first. |
| **Findings checked twice** | A verifier tries to refute every finding (up to 24 per pass). A fresh, independent judge re-checks what survives. Only confirmed bugs get fixed. |
| **Full coverage** | Every changed file ends as `scanned`, `deep-reviewed`, `skipped` or `needs-human`. The report lists what was **not** checked. |
| **Spend where it matters** | Cheap scouts read everything first. Budget follows how **critical** the files are, not how many there are. |
| **Last fixes get checked too** | After the final fix, a report-only closing check re-reads exactly what changed, so a late fix cannot slip through. |
| **Big changes stay checked** | Verifier and judge work in batches, so a 60-file change gets the same scrutiny as a 6-file one. |
| **You stay in charge of length** | 2 passes by default, 3 at most. Past that it stops and asks you. |
| **Your own eval set** | Every loop saves its verdicts as a scoring case in `~/.claude/review-reports/<repo>/evals/`. |
| **Picks the agent for you** | The installer-owned `~/.claude/rules/routing.md` (from `snippets/routing.md`) sends each task to the right agent and model. |
| **It learns** | Each run can write lessons for your repo. The next review reads them. You decide what becomes a permanent rule. |
| **Safe by default** | The review itself never pushes, posts, commits or touches your branch, and its reviewers are read-only (`disallowedTools: Write, Edit`); only the implementer edits. PR fixes come back as a patch. On a local branch the fix step writes **uncommitted changes** to your working tree (skipped for files you edited meanwhile), which you can discard. Reports stay on your machine. |

## The loop

<img src="assets/loop.svg" alt="The review loop" width="100%"/>

1. **Scan and size.** Haiku-class scouts read every file once and rank it critical, important or routine. The token budget is sized from that ranking.
2. **Review.** Specialist lenses (correctness, contracts, security, and regression and simplicity) take the riskiest files first, in parallel, with callers and tests. The last one checks that nothing existing breaks and flags duplicated, dead or unneeded code (DRY, KISS, YAGNI). The depth follows a **risk tier**, recorded as `riskTier` in `summary.json`: `low` (docs, copy, formatting) runs at most the correctness lens, and in a loop the judge rules on the verified findings; `medium` (everything else) runs the normal lenses and judges every claim; `high` (auth, permissions, tenancy, migrations, secrets, payments, dependencies, CI or deploy, or unsure) runs every lens including security and judges every claim.
3. **Verify.** A verifier tries to knock down each finding against the real code.
4. **Judge.** A fresh agent with no web access rules on each claim from the code alone, without seeing the verifier's reasoning.
5. **Fix.** Only confirmed bugs are fixed. For a PR you get a `fix.patch` to apply. On your local branch the fix is left as uncommitted changes, and skipped for any file you edited meanwhile.
6. **Re-check.** The next pass reviews only what the fix touched. Repeats up to the cap (2 by default), never more than 3.
7. **Report.** One numbered report per pass in `~/.claude/review-reports/`, never inside your repo.

The reviewer runs its helpers in the background, so it hands back several times. Each reply starts with its status: `REVIEW RUNNING` (still working: wait, and leave the tree alone), `REVIEW NEEDS ANSWER` or `REVIEW DONE`.

**Per-repo profile (optional).** `~/.claude/review-reports/<repo>/profile.md` holds what every review of that repo must know and cannot work out: `## Checks` (the only commands it may run, or `none`), `## Never` (commands not to run, paths not to open), `## Baseline` (checks that already fail on the base branch), `## Decisions` (choices already made) and `## Facts`. It lives on your machine, never in the repo, and it can only narrow a review: it never allows running a PR's code, a commit or a push.

Want a second reviewer? Ask for a second opinion and, if the Superpowers review or `/code-review` is installed, `/review-loop` runs it first and feeds its findings into the same verify-and-judge steps. It is opt-in because it costs a full extra review.

It also runs your repo's own typecheck, lint and tests on a local branch. For a PR it does that only when you say "run checks", because tests execute the author's code.

## It keeps notes

<img src="assets/learning.svg" alt="Self-learning" width="100%"/>

- After a run, a retro step writes short lessons for that repo (for example, a pattern that keeps producing false alarms).
- The next review reads them first, so you do not re-explain your codebase.
- Promoting a lesson to a global rule needs **your** approval. Nothing rewrites itself behind your back.
- Lessons live in plain files under `~/.claude/review-reports/`, outside your repo, so nothing is added to your project. Lessons come from your real loop runs. A lesson can lower a suspect's priority and never stops a check; refutation lessons are ignored for security files and until they repeat.
- The lessons file is capped so every review stays cheap to start: 20 lines on `budget`, 60 on `standard`, 100 on `max`. Lowest-hit and oldest lessons are dropped first. Change it with `--lessons-cap N`.

## Spend tokens like you mean it

<img src="assets/budget.svg" alt="Token budget" width="100%"/>

- **Sized by criticality.** A one-file auth change gets more depth than fifty renamed imports.
- **Step-down, not cut-off.** The first half of the budget is spent at full strength. After that, review lenses step down one model tier at a time. The **verifier and judge are never downgraded**: they are the accuracy gate.
- **A share kept for the gate.** In a loop, scouts and first-read lenses may spend 55% of each pass's share (70% in a single review). The rest is kept so that every finding raised can still be verified, judged and fixed. Files left unread are listed, and the next pass reads them first.
- **Hard limit.** At the ceiling it finishes the fixes for what it already found, starts nothing new and lists what is unread.
- **You set the dial:**

```bash
node dist/install.js --token-limit 800000   # ceiling for the first pass; a loop gets 60% more per extra pass (0 = none)
node dist/install.js --token-scale 0.5      # halve every sizing number
```

A 3-pass loop on a very large PR can use over a million subagent tokens, so set a ceiling with `--token-limit`. It counts subagent tokens and checks between phases. Calibrate once with a real review and your usage view.

## The crew

<img src="assets/team.svg" alt="The agent crew" width="100%"/>

You call one agent. The rest are spawned for you, each on the cheapest model that can do its job.

| Agent | Job | `standard` model |
|---|---|---|
| `code-reviewer` | runs the whole loop | opus |
| `review-scout`, `review-lens`, `review-verifier`, `review-judge` | scan, deep review, refute, judge | haiku, sonnet, opus, opus |
| `scout` | find files, grep, summarise logs | haiku |
| `implementer` | build a defined task, run tests | sonnet |
| `researcher` | brainstorm, plan, research, root-cause | opus |
| `deep-thinker`, `security-auditor` | last resort for one hard call | opus (`max`: fable; see below) |

Effort is set per agent in its frontmatter: `low` for `scout` and `review-scout`; `medium` for `implementer` and `review-lens`; `high` for `code-reviewer`, `researcher`, `deep-thinker`, `security-auditor`, `review-verifier` and `review-judge`. `security-auditor` runs on fable unless you have Mythos access: the `max` preset names `mythos`, which needs Cyber Verification Program access.

Not just reviews. The routing rules file (`~/.claude/rules/routing.md`, written by default at install) is inline first: Claude does the work itself and delegates only for parallel independent work, noisy reads that would flood the context, a fresh-context review, or a well-scoped task a cheaper model can do. When a check or result fails it escalates one tier, never up front. The escalation rows (`deep-thinker`, `security-auditor`) are mandatory once their trigger is met. If you name an agent, it uses that one:

```bash
node dist/install.js --no-routing   # rules/routing.md is written by default; this skips it
```

It covers whole workflows, not only single hand-offs. "Do all the security fixes" becomes: triage (opus), one implementer per independent fix in parallel (sonnet), an opus review of each sensitive fix by an agent that did not write it, then the review loop on the whole change. Routing is steering, not a guarantee. Skim what it picked at first.

## See it work

<p align="center"><img src="docs/sample-report.png" alt="Sample review report" width="80%"/></p>

[Open the full sample report](docs/sample-report.html) (download, then open in a browser). It is from a small demo repo with planted bugs: the 2-pass loop found and fixed 4 of them. How accuracy is checked is in [docs/DESIGN.md](docs/DESIGN.md).

## Evidence

One real run, anonymised: an uncommitted **66-file security-fix change** to a GraphQL API (about 2,200 changed lines), reviewed with `max`-style settings over three loops (8 passes).

| | |
|---|---|
| Passes | 3 + 3 + 2, each loop stopping at the cap or when a pass found nothing |
| Bugs confirmed by the judge and fixed | about 30 (17, then 5, then 8), including **4 blockers** (a feed that came back empty for a whole user type, a check that never ran, a crash, a wrong-record load) |
| Decisions surfaced, not guessed | 1 blocker needed an owner call (who may see what); it was asked, then built |
| Tokens | about 3.6M subagent tokens across the 3 loops (not counting the orchestrator) |
| Same task, no loop | the same security work done in another session without the loop shipped 7 unreviewed fixes |

The harness also reviewed its own code with no token ceiling: 2 loops, every finding verified and judged, about 50 defects fixed, and every fix re-checked by a final judge (about 2.5M tokens in the second loop).

Real cases for scoring build themselves from your own runs ([evals/](evals/README.md)).

## Install in a minute

Needs macOS or Linux, Node 18+, git, Claude Code 2.1.271 or newer. `gh` is optional (for PRs).

**One prompt.** Paste into Claude Code. It asks which models you can use, installs, checks, and tells you how to start:

```text
Install https://github.com/wilson-3097/claude-agentic-harness for me. Follow its INSTALL.md.
```

**Or by hand:**

```bash
git clone https://github.com/wilson-3097/claude-agentic-harness
cd claude-agentic-harness
npm install && npm run build
node dist/install.js --dry-run            # preview
node dist/install.js --preset standard
```

**Every plan gets the loop.** The default is a 2-pass loop; ask for "a single review" if you want one pass; you can ask for up to 3, never more.

| Your plan | Preset | Models | Loop |
|---|---|---|---|
| Pro | `budget` | sonnet, haiku | 2 passes, smaller budgets |
| Max | `standard` | opus, sonnet, haiku | 2 passes |
| Max with top-tier access | `max` | adds fable; security-auditor and the judge name mythos (needs Cyber Verification Program access; without it use `--set security-auditor=fable`) | 3 passes |
| Unsure, or one model | `inherit` | whatever your session uses | 2 passes |

Pick the row that matches your plan. If an agent names a model you cannot use: `node dist/install.js --set <agent>=<model>`. Existing agents, commands and skills that differ are never overwritten without `--force`; they are backed up to `~/.claude/backups/` first. After you pull a newer version, run the installer with `--force`, or a skill that changed keeps its old text.

The installer owns `~/.claude/rules/routing.md` and rewrites it whole from `snippets/routing.md` (`--routing` is the default, `--no-routing` skips it). A hand-edited `routing.md` is backed up to `~/.claude/backups/` before it is replaced. The installer never edits your `CLAUDE.md`; if that file still holds an old `claude-agentic-harness:start/end` block, it warns and you remove the block by hand. Past 60 files or 3000 lines the reviewer asks you to confirm or narrow the scope.

**Keep your own settings in a file, and check for drift.** Put a full config (the shape of a `models.json` preset) in a file such as `local.json` and pass `--config local.json`. `--check` renders it in memory and compares it with what is installed (agents, commands, skills, `rules/routing.md`, review-reports scripts and `budget.json`): it prints the files that differ and exits 1 on drift, 0 when clean. `local.json` in this repo is the maintainer's live setup: the `max` preset with the judge on opus, 2 passes and a 1.5M token ceiling.

```bash
node dist/install.js --config local.json --check
```

Run it on a branch, a PR number, or plain words: "use the code-reviewer agent on my branch".

**As a plugin.** For the agents and the `/claude-agentic-harness:review-loop` and `/claude-agentic-harness:verify-checklist` skills without cloning anything:

```text
/plugin marketplace add wilson-3097/claude-agentic-harness
/plugin install claude-agentic-harness@claude-agentic-harness
```

Plugin agents run on your session's model (the `inherit` preset). Claude Code applies a plugin agent's tools, turn limit, effort and `omitClaudeMd` settings; it does not apply `hooks`, `mcpServers` or `permissionMode` from plugin agents, and this harness does not use them. The installer above stays the way to pick a preset (`standard`, `budget`, `max`), set a token limit, get the budget governor (`budget.cjs`) and add the routing block.

## Safe by design

- The review itself never edits your files, posts to GitHub, pushes, or touches your branch. A PR is reviewed in a separate checkout and fixes come back as `fix.patch`. On a local branch, confirmed fixes are written to your working tree as uncommitted changes (never committed), and only for files you have not edited since the current pass began (checked by content hash, taken again at the start of every pass). Do not edit those files while a loop runs.
- Only the implementer edits, only for judge-confirmed bugs, and never commits.
- Diffs, PR text and code are treated as data, never instructions. Every agent has a tool allowlist, and the scout, lens, verifier and judge also carry `disallowedTools` so they cannot edit files (edit `tools:` in `agents/*.md` and re-run the installer). The judge has no web tools. Helpers keep `Bash` to read git history and run checks. For untrusted code, run the review in a container or a disposable machine.
- Nothing leaves your machine except normal Claude API calls.

## Help it get better

After a review, run:

```text
/review-feedback
```

It prints an anonymous block (counts only: no file names, titles, code or repo names). Paste it into a [feedback issue](../../issues/new/choose) with three lines: real bugs, false alarms, missed bugs. That is the evidence that tunes the next version.

It also asks you to label each finding (`real`, `false-alarm`, or a `missed` bug) and saves the labels to `~/.claude/review-reports/labels.jsonl` (opaque run id, finding id, stage, label, date; no code, file or repo names). `node ~/.claude/review-reports/review-precision.cjs` then prints verifier precision, judge precision and the missed count. Relabelling a finding counts once. Labels never leave your machine. Every pass's `summary.json` is checked by `validate-summary.cjs` (verdict values, `fixed` as a list, numeric token fields).

## More

- [docs/DESIGN.md](docs/DESIGN.md): how the loop, self-learning and budget work, and the design principles.
- [evals/](evals/README.md): score the reviewer on your own cases.
- `node dist/install.js --help` lists every flag. `npm test` verifies the install.
- Contributors: `scripts/verify-stop.sh` is an optional Claude Code Stop hook. It runs `npm test` when `src/`, `agents/`, `snippets/` or test files changed since the upstream base, skips it when the same tree already passed (cached per tree), and never blocks twice in a row. Wire it into your own `.claude/settings.json` if you want it.

MIT
