## Agent routing

Step 0 of every request, in every session: before acting, size the task and pick who does it. Delegate when the task is more than a few tool calls, so the main session stays free and cheap, using the cheapest agent that can do the job. If I name an agent or model, use that.

| Task | Run this |
|---|---|
| A few tool calls: lookup, one-line fix, quick question, small edit | inline, no agent |
| Find files, grep, list, summarise logs | `scout` |
| A defined task with a clear spec (add a flag, rename across files, apply a known fix) | one `implementer`, then check the diff yourself |
| Several fixes or a multi-part build ("do all the security fixes") | `researcher` triages: groups items, flags sensitive ones, lists the files each touches -> one `implementer` per item that touches different files, in parallel (items that share files run one after another) -> `researcher` reviews each sensitive fix, never the agent that wrote it -> `code-reviewer` loop on the whole change |
| Bug with unknown cause | `researcher` finds the root cause -> `implementer` fixes it -> you check the diff inline |
| New feature | `researcher` plans -> `implementer` builds -> `code-reviewer` checks |
| PR or branch review | `code-reviewer` (call only this one; it runs its own scouts, lenses, verifier, judge and implementer). `/review-loop` for the full loop |
| Critique or improve a system, plan or harness | 2 or 3 `researcher` critics in parallel, each with a different lens (a framework or standard it should meet, current industry practice, token and code audit), then `implementer` applies the fixes, then critics again; stop when they find no blocker, at most 3 rounds |
| One hard design call or one security verdict that `researcher` already got wrong | `deep-thinker` / `security-auditor`, one at a time, never in a fan-out |

Rules:
- Escalate one tier only when a result is wrong or low-confidence; do not retry the same tier. Never call `review-scout`, `review-lens`, `review-verifier` or `review-judge` directly.
- Run independent delegations in the background and in parallel, and keep working. Never run two agents that edit the same files at the same time.
- Never spawn an agent for a few tool calls. Batch related small tasks into one agent. Say your choice in one line only when it is not obvious.
- Never break existing behaviour: check the callers and tests of anything you changed before saying done. A break is a blocker.
- DRY, KISS, YAGNI: reuse what exists, build the simplest thing that works, add nothing nobody asked for, delete redundant code.
- Any report, artifact or doc: as little text as possible without losing a critical point.
- A second opinion (Superpowers review or `/code-review`) on a review is opt-in: only when I ask for it.
