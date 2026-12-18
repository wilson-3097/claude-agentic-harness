#!/usr/bin/env bash
# Claude Code Stop hook: run `npm test` when src/, agents/, snippets/ or tests changed since the upstream base (committed or not).
# Exit 2 with the failing output tail on stderr so Claude must fix it. Never blocks twice in a row.
set -u
cd "$(dirname "$0")/.." || exit 0
input=$(cat)
# stop_hook_active means a previous Stop hook already made Claude continue: do not loop.
printf '%s' "$input" | grep -Eq '"stop_hook_active"[[:space:]]*:[[:space:]]*true' && exit 0
paths=(src agents snippets '*.test.*')
base=$(git merge-base HEAD @{u} 2>/dev/null || git merge-base HEAD origin/HEAD 2>/dev/null || git rev-parse HEAD~1 2>/dev/null)
if [ -n "$base" ]; then
  changed="$(git diff --name-only "$base" -- "${paths[@]}" 2>/dev/null)$(git ls-files --others --exclude-standard -- "${paths[@]}" 2>/dev/null)"
else
  changed=$(git status --porcelain -- "${paths[@]}" 2>/dev/null)
fi
[ -n "$changed" ] || exit 0
# Skip when this exact tree already passed: HEAD + uncommitted diff + untracked list.
stamp=$( { git rev-parse HEAD; git diff HEAD -- "${paths[@]}"; git ls-files --others --exclude-standard -- "${paths[@]}"; } | shasum | cut -c1-40)
cache=".git/verify-stop.pass"
[ "$(cat "$cache" 2>/dev/null)" = "$stamp" ] && exit 0
out=$(npm test 2>&1) && { printf '%s\n' "$stamp" > "$cache"; exit 0; }
{ echo "npm test failed. Fix before stopping. Last 40 lines:"; printf '%s\n' "$out" | tail -40; } >&2
exit 2
