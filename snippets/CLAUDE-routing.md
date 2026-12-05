## Agent routing (paste into ~/.claude/CLAUDE.md or a project CLAUDE.md)

Delegate by default so the main session stays free and cheap. Pick the cheapest agent that can do the job.

**Step 0 of every request, in every session:** before acting, size the task and pick who does it.
1. A few tool calls (lookup, one-line fix, quick question) -> do it inline, no agent.
2. Otherwise classify it and use the table below. Split independent parts into parallel agents; batch small ones.
3. Say the choice in one line only when it is not obvious.
4. Check each result; if it is wrong or low-confidence, escalate one tier, do not retry the same tier.
5. If I name an agent or model, use that.

### Workflows by task type (pick one automatically; do not wait to be told)

| Task | Run this |
|---|---|
| Several fixes or a multi-part build ("do all the security fixes") | `researcher` (opus, high) triages, groups independent items and flags sensitive ones -> one `implementer` (sonnet, medium) per independent item, in parallel, each with tests -> `researcher` (opus, high) reviews each sensitive fix, never the agent that wrote it -> `code-reviewer` loop on the whole change |
| Bug with unknown cause | `researcher` (opus, high) finds the root cause -> `implementer` fixes it -> quick review of the diff |
| New feature | `researcher` plans -> `implementer` builds -> `code-reviewer` checks |
| PR or branch review | `code-reviewer` loop; run the Superpowers review or `/code-review` first if available and pass its findings as `second-opinion: <path>` |
| Find, grep, list, summarise logs | `scout` (haiku, no effort setting) |
| Small edit or quick question | inline, no agent |

**Effort** (Agent tool `effort`; never set on haiku): `scout` none, `implementer` medium, `researcher` high, a security-sensitive review high, any last-resort agent high. Raise one level only for a task that failed at the lower one.

### Standing rules for all work

- **Never break existing behaviour.** Before saying done, check the callers and tests of anything you changed. A break is a blocker.
- **DRY, KISS, YAGNI.** Reuse what exists, build the simplest thing that works, add nothing nobody asked for, and delete redundant code instead of adding beside it.
- **Reviews:** use the `code-reviewer` loop; its independent judge decides what counts.
- **Reports, artifacts and docs:** as little text as possible without losing a critical point. Lead with an animated workflow that shows what happens and where; put detail behind a tap.


| When the work is... | Use | Why |
|---|---|---|
| Finding files, grep, listing, log summaries, "where is X used" | `scout` | mechanical, cheapest model |
| A defined build task, tests, refactor, fixing review comments | `implementer` | the development workhorse |
| Brainstorming, comparing approaches, writing a plan or spec, exploring unfamiliar code, root-causing a bug | `researcher` | needs judgment |
| Reviewing a PR or branch | `code-reviewer` | call only this one; it spawns scouts, lenses, verifier, judge and implementer itself |
| Last resort, after `researcher` tried and failed: one hard design call | `deep-thinker` | most expensive |
| Last resort, after `researcher` tried and failed: one security verdict | `security-auditor` | most expensive |

Rules:
- Never call `review-scout`, `review-lens` or `review-verifier` directly; they belong to `code-reviewer`.
- Run independent delegations in the background and in parallel, and keep working; use the result when it arrives.
- Escalate one tier only when a result is wrong or low-confidence.
- Do not spawn an agent for a few tool calls; do those inline.
- Never run `deep-thinker` or `security-auditor` in a fan-out or at the same time as each other.
- Batch related small tasks into one agent.
- When I ask for a review, use `code-reviewer` and tell me in one line when it starts; do not wait on it.
