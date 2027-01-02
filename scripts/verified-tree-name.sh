#!/usr/bin/env bash
set -uo pipefail

tree="${TREE:-}"
if [ -z "$tree" ]; then
  tree=$(gh api "repos/$GITHUB_REPOSITORY/commits/$GITHUB_SHA" --jq .commit.tree.sha 2>/dev/null || true)
fi
key=$(printf '%s' "$KEY" | sha256sum | cut -c1-12)
echo "tree=$tree" >> "$GITHUB_OUTPUT"
if [ -n "$tree" ]; then
  echo "name=${RECORD_PREFIX:-verified}-$key-$tree" >> "$GITHUB_OUTPUT"
fi
