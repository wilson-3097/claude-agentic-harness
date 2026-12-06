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

The loop is on for **every plan**, Pro included. Cheaper plans get smaller budgets and cheaper models, not a lesser process.

## What you get

| | |
|---|---|
| **A loop that finishes the job** | Review, verify, judge, fix, re-review. It stops when a pass finds nothing verified, when the judge confirms nothing, or at 3 passes. |
| **Findings you can trust** | A verifier tries to refute every finding. A fresh, independent judge re-checks what survives. Only confirmed bugs get fixed. |
| **Honest coverage** | Every changed file ends as `scanned`, `deep-reviewed`, `skipped` or `needs-human`. The report lists what was **not** checked. |
| **Spend where it matters** | Cheap scouts read everything first. Budget follows how **critical** the files are, not how many there are. |
| **It learns** | Each run can write lessons for your repo. The next review reads them. You decide what becomes a permanent rule. |
| **Safe by default** | Review never edits your files, pushes, posts, or touches your branch. PR fixes come back as a patch; local fixes land as uncommitted changes you can discard. Reports stay on your machine. |

## The loop

<img src="assets/loop.svg" alt="The review loop" width="100%"/>

1. **Scan and size.** Haiku-class scouts read every file once and rank it critical, important or routine. The token budget is sized from that ranking.
2. **Review.** Specialist lenses (correctness, contracts, security, and regression and simplicity) take the riskiest files first, in parallel, with callers and tests. The last one checks that nothing existing breaks and flags duplicated, dead or unneeded code (DRY, KISS, YAGNI).
3. **Verify.** A verifier tries to knock down each finding against the real code.
4. **Judge.** A fresh agent with no web access rules on each claim from the code alone, without seeing the verifier's reasoning.
5. **Fix.** Only confirmed bugs are fixed. For a PR you get a `fix.patch` to apply. On your local branch the fix is left as uncommitted changes, and skipped for any file you edited meanwhile.
6. **Re-check.** The next pass reviews only what the fix touched. Repeats up to the cap, never more than 3.
7. **Report.** One numbered report per pass in `~/.claude/review-reports/`, never inside your repo.

Want a second reviewer? Ask for a second opinion and, if the Superpowers review or `/code-review` is installed, `/review-loop` runs it first and feeds its findings into the same verify-and-judge steps. It is opt-in because it costs a full extra review.

It also runs your repo's own typecheck, lint and tests on a local branch. For a PR it does that only when you say "run checks", because tests execute the author's code.

## It gets better the more you use it

<img src="assets/learning.svg" alt="Self-learning" width="100%"/>

- After a run, a retro step writes short lessons for that repo (for example, a pattern that keeps producing false alarms).
- The next review reads them first, so you do not re-explain your codebase.
- Promoting a lesson to a global rule needs **your** approval. Nothing rewrites itself behind your back.
- Lessons come from real loop runs, so the first review is the weakest and it improves from there. A lesson can only lower a suspect's priority, never stop a check, and refutation lessons are ignored for security files and until they repeat.
- The lessons file is capped so every review stays cheap to start: 20 lines on `budget`, 60 on `standard`, 100 on `max`. Lowest-hit and oldest lessons are dropped first. Change it with `--lessons-cap N`.

## Spend tokens like you mean it

<img src="assets/budget.svg" alt="Token budget" width="100%"/>

- **Sized by criticality.** A one-file auth change gets more depth than fifty renamed imports.
- **Step-down, not cut-off.** The first half of the budget is spent at full strength. After that, review lenses step down one model tier at a time. The **verifier and judge are never downgraded**: they are a small share of tokens and the accuracy gate.
- **Hard limit.** At the ceiling it stops and lists what is unread.
- **You set the dial:**

```bash
node dist/install.js --token-limit 800000   # ceiling for the first pass; a loop gets 60% more per extra pass (0 = none)
node dist/install.js --token-scale 0.5      # halve every sizing number
```

A 3-pass loop on a very large PR can use over a million subagent tokens, so set a ceiling if you care. It counts subagent tokens only and checks between phases (one parallel batch can overshoot). Calibrate once with a real review and your usage view.

## The crew

<img src="assets/team.svg" alt="The agent crew" width="100%"/>

You call one agent. The rest are spawned for you, each on the cheapest model that can do its job.

| Agent | Job | `standard` model |
|---|---|---|
| `code-reviewer` | runs the whole loop | opus |
| `review-scout`, `review-lens`, `review-verifier` | scan, deep review, refute | haiku, sonnet, opus |
| `scout` | find files, grep, summarise logs | haiku |
| `implementer` | build a defined task, run tests | sonnet |
| `researcher` | brainstorm, plan, research, root-cause | opus |
| `deep-thinker`, `security-auditor` | last resort for one hard call | opus (higher in `max`) |

Not just reviews. The routing block (offered during install, recommended) makes Claude size up **every request first** and hand it to the right agent and model, so you never have to say "use this agent":

```bash
node dist/install.js --claude-md      # adds a marked block to ~/.claude/CLAUDE.md; safe to re-run
```

It covers whole workflows, not only single hand-offs. "Do all the security fixes" becomes: triage (opus), one implementer per independent fix in parallel (sonnet), an opus review of each sensitive fix by an agent that did not write it, then the review loop on the whole change. It also sets the effort level per agent. Routing is steering, not a guarantee. Skim what it picked at first.

## See it work

<p align="center"><img src="docs/sample-report.png" alt="Sample review report" width="80%"/></p>

[Open the full sample report](docs/sample-report.html) (download, then open in a browser). It is from a small demo repo with planted bugs: the 2-pass loop found and fixed 4 of them. A demo, not a benchmark. How accuracy is checked, and what was and was not tested, is in [docs/DESIGN.md](docs/DESIGN.md).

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

**Every plan gets the loop.** The default is a 2-pass loop; ask for "a single review" if you want one pass; the cap is always 3.

| Your plan | Preset | Models | Loop |
|---|---|---|---|
| Pro | `budget` | sonnet, haiku | 2 passes, smaller budgets |
| Max | `standard` | opus, sonnet, haiku | 2 passes |
| Max with top-tier access | `max` | adds fable and a mythos-class judge | 3 passes |
| Unsure, or one model | `inherit` | whatever your session uses | 2 passes |

These are starting points, not verified limits. If an agent names a model you cannot use: `node dist/install.js --set <agent>=<model>`. Existing agents with the same names are never overwritten without `--force`; they are backed up to `~/.claude/backups/` first.

Run it on a branch, a PR number, or plain words: "use the code-reviewer agent on my branch".

## Safe by design

- The review itself never edits your files, posts to GitHub, pushes, or touches your branch. A PR is reviewed in a separate checkout and fixes come back as `fix.patch`. On a local branch, confirmed fixes are written to your working tree as uncommitted changes (never committed), and only for files you have not edited since the review began (checked by content hash). Do not edit those files while a loop runs.
- Only the implementer edits, only for judge-confirmed bugs, and never commits.
- Diffs, PR text and code are treated as data, never instructions. Every agent has a tool allowlist (edit `tools:` in `agents/*.md` and re-run the installer). The judge has no web tools. Every helper does have `Bash` (to read git history and run checks), so a poisoned diff could in principle make one reach the network: the guarantees are instructions plus allowlists, not a sandbox. For untrusted code, review in a container or a disposable machine.
- Nothing leaves your machine except normal Claude API calls.

## Help it get better

After a review, run:

```text
/review-feedback
```

It prints an anonymous block (counts only: no file names, titles, code or repo names). Paste it into a [feedback issue](../../issues/new/choose) with three lines: real bugs, false alarms, missed bugs. That is the evidence that tunes the next version.

## More

- [docs/DESIGN.md](docs/DESIGN.md): how the loop, self-learning and budget work, and the design principles.
- [evals/](evals/README.md): score the reviewer on your own cases.
- `node dist/install.js --help` lists every flag. `npm test` verifies the install.

MIT
