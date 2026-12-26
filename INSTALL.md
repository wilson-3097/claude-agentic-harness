# Install guide for Claude Code

This file is written for Claude Code. If a user gave you this repo's link and asked you to install it, follow these steps in order. Keep your messages to the user short.

1. **Check the basics.** Run `node -v` (need 18 or newer) and `git --version`. If either is missing, tell the user and stop.
2. **Ask one question, then wait:** which models can they use? Offer these presets and recommend `standard` if they are unsure:
   - `standard`: opus, sonnet, haiku. Two-pass loop.
   - `budget`: sonnet and haiku only. Two-pass loop, smaller budgets.
   - `inherit`: every agent uses the session's model. Best when they have one model or do not know. Two-pass loop.
   - `max`: also needs `fable`; the preset names `claude-mythos-5-2` for security-auditor, which needs Cyber Verification Program access (override with `--set` if your account lacks it); three-pass loop.
3. **Get the code** into a fresh folder outside any project (for example `~/claude-agentic-harness`): `git clone <link> <folder>`. If the folder exists, ask before touching it.
4. **Build:** `cd <folder> && npm install && npm run build`.
5. **Preview first:** `node dist/install.js --preset <choice> --dry-run`. Show the user the agent-to-model list.
6. **Install:** `node dist/install.js --preset <choice>`. If it stops because agents with the same names already exist, show which ones and ask. Only add `--force` if they say yes; it backs the old files up to `~/.claude/backups/`.
7. **Add the routing rules (recommended):** tell them it makes Claude pick the right agent and model for every task automatically, so they never have to name an agent. It is on by default: the installer writes the whole file `~/.claude/rules/routing.md` (`--no-routing` skips it) and never edits `CLAUDE.md`. Safe to re-run.
8. **Verify:** run `npm test` in the folder and list the installed files in `~/.claude/agents/`. Report any failure plainly.
9. **Finish with four lines:** what was installed and with which models, that they should restart Claude Code or open `/agents`, how to start (the `/review-loop` skill, or "review my branch"), and how to change a model later (`--set <agent>=<model>`).

Plugin route (agents and the `/claude-agentic-harness:review-loop` and `/claude-agentic-harness:verify-checklist` skills only, every agent on the session's model): `/plugin marketplace add wilson-3097/claude-agentic-harness`, then `/plugin install claude-agentic-harness@claude-agentic-harness`. Steps 2 to 7 remain the way to choose a preset and add the budget governor and routing block.

Rules: do not edit anything outside `~/.claude` and the clone folder, do not push or commit anything, and do not run `--force` without an explicit yes. If a model they name is not available to them, switch that agent to `inherit` and say so.
