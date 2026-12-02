## Model routing (paste into ~/.claude/CLAUDE.md or a project CLAUDE.md)

The agents only stay cheap if the main session routes work to the right tier.

| Task | Agent |
|---|---|
| Mechanical: grep, listing, polling, bulk rename, log summaries | `scout` |
| Defined implementation, tests, refactors, review fixes | `implementer` |
| Judgment: plans, research, exploring code, design trade-offs, root-causing bugs | `researcher` |
| Thorough PR / branch review | `code-reviewer` |
| Last resort only, after `researcher` tried and failed: hard design call | `deep-thinker` |
| Last resort only, after `researcher` tried and failed: one security verdict | `security-auditor` |

Rules:
- Use the cheapest agent that can do the job; escalate one tier only when its result is wrong or low-confidence.
- Do not spawn an agent for work that is a few tool calls.
- Never run `deep-thinker` or `security-auditor` in a fan-out or in parallel with each other.
- Batch related small tasks into one agent.
