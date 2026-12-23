#!/usr/bin/env bash
set -uo pipefail

if hits=$(gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=$NAME&per_page=30" \
  --jq '[.artifacts[] | select(.expired | not) | select(.workflow_run.head_repository_id == .workflow_run.repository_id)] | length' \
  2>&1); then
  failure=""
else
  failure="$hits"
fi

if [ -z "$failure" ] && ! [[ "$hits" =~ ^[0-9]+$ ]]; then
  failure="unexpected answer: $hits"
fi

if [ -n "$failure" ]; then
  echo "::warning::Could not look up verified trees, so the gate runs. The job needs actions: read. ${failure//$'\n'/ }"
  echo "verified=false" >> "$GITHUB_OUTPUT"
elif [ "$hits" -gt 0 ]; then
  echo "verified=true" >> "$GITHUB_OUTPUT"
  echo "::notice::Tree ${NAME##*-} already passed this gate; skipping it."
else
  echo "verified=false" >> "$GITHUB_OUTPUT"
fi
