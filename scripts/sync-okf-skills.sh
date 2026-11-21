#!/usr/bin/env bash
set -euo pipefail

REPO_URL="https://github.com/open-knowledge-format/open-knowledge-format.git"
COMMIT="${1:-527e81aff55992be21507e97004286789126f88c}"
SKILLS=(okf-generate okf-consume)
TARGETS=(.agents/skills .claude/skills)

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git -C "$TMP" init -q
git -C "$TMP" remote add origin "$REPO_URL"
git -C "$TMP" fetch -q --depth 1 origin "$COMMIT"
git -C "$TMP" checkout -q FETCH_HEAD

for target in "${TARGETS[@]}"; do
  mkdir -p "$ROOT/$target"
  for skill in "${SKILLS[@]}"; do
    rm -rf "${ROOT:?}/$target/$skill"
    cp -R "$TMP/skills/$skill" "$ROOT/$target/$skill"
    cp "$TMP/LICENSE.md" "$ROOT/$target/$skill/LICENSE.md"
    find "$ROOT/$target/$skill" \( -name '__pycache__' -o -name '*.pyc' \) -prune -exec rm -rf {} +
  done
done

echo "동기화 완료: ${SKILLS[*]} @ ${COMMIT:0:7} → ${TARGETS[*]}"
