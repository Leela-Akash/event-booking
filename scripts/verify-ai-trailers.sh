#!/usr/bin/env bash
# Verifies every commit carries the Incubyte AI co-author trailer, preceded by two blank lines.
# Merge commits (e.g. GitHub PR merges made by the owner) are skipped: no AI is involved in them.
# Usage: scripts/verify-ai-trailers.sh [git-rev-range]   (default: all commits reachable from HEAD)
set -euo pipefail
range="${1:-HEAD}"
trailer='Co-authored-by: Claude Code <AI@users.noreply.github.com>'
missing=0
for sha in $(git rev-list --no-merges "$range"); do
  body="$(git log -1 --format=%B "$sha")"
  if ! printf '%s\n' "$body" | grep -qxF "$trailer"; then
    echo "MISSING trailer: $(git log -1 --format='%h %s' "$sha")"
    missing=$((missing + 1))
    continue
  fi
  # two blank lines directly before the trailer
  if ! printf '%s\n' "$body" | awk -v t="$trailer" '
      { lines[NR] = $0 }
      END { for (i = 1; i <= NR; i++) if (lines[i] == t) { ok = (i >= 3 && lines[i-1] == "" && lines[i-2] == ""); exit !ok } exit 1 }'; then
    echo "BAD SPACING (need two blank lines before trailer): $(git log -1 --format='%h %s' "$sha")"
    missing=$((missing + 1))
  fi
done
if [ "$missing" -ne 0 ]; then echo "$missing commit(s) failed"; exit 1; fi
echo "All commits carry the AI co-author trailer."
