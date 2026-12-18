#!/usr/bin/env bash
# Claude Code Stop hook: run `npm test` when src/, agents/, snippets/ or tests have uncommitted changes.
# Exit 2 with the failing output tail on stderr so Claude must fix it. Never blocks twice in a row.
set -u
cd "$(dirname "$0")/.." || exit 0
input=$(cat)
# stop_hook_active means a previous Stop hook already made Claude continue: do not loop.
printf '%s' "$input" | grep -Eq '"stop_hook_active"[[:space:]]*:[[:space:]]*true' && exit 0
[ -n "$(git status --porcelain -- src agents snippets '*.test.*' 2>/dev/null)" ] || exit 0
out=$(npm test 2>&1) && exit 0
{ echo "npm test failed. Fix before stopping. Last 40 lines:"; printf '%s\n' "$out" | tail -40; } >&2
exit 2
