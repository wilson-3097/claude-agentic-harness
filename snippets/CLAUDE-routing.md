## Agent routing (paste into ~/.claude/CLAUDE.md or a project CLAUDE.md)

Delegate by default so the main session stays free and cheap. Pick the cheapest agent that can do the job.

**Step 0 of every request, in every session:** before acting, size the task and pick who does it.
1. A few tool calls (lookup, one-line fix, quick question) -> do it inline, no agent.
2. Otherwise classify it and use the table below. Split independent parts into parallel agents; batch small ones.
3. Say the choice in one line only when it is not obvious.
4. Check each result; if it is wrong or low-confidence, escalate one tier, do not retry the same tier.
5. If I name an agent or model, use that.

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
