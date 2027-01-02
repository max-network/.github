#!/usr/bin/env bash
set -uo pipefail

ARCHIVE=build-output.tgz
cd "$GITHUB_WORKSPACE" || exit 1

paths=()
while IFS= read -r line; do
  line="${line%$'\r'}"
  line="${line%/}"
  [ -n "${line//[[:space:]]/}" ] || continue
  case "/$line/" in
    //*|*/../*|*/./*|/-*) echo "::error::build-output takes paths inside the repository, got '$line'"; exit 1 ;;
  esac
  paths+=("$line")
done <<< "${OUTPUT_PATH:-}"
[ "${#paths[@]}" -gt 0 ] || { echo "::error::build-output needs at least one path"; exit 1; }

miss() {
  echo "::${2:-notice}::${1//$'\n'/ } The build runs."
  echo "restored=false" >> "$GITHUB_OUTPUT"
  exit 0
}

pack() {
  tar -czf "$RUNNER_TEMP/$ARCHIVE" -- "${paths[@]}"
}

restore() {
  local hits id digest sha stage
  hits=$(gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=$NAME&per_page=30" \
    --jq '.artifacts[] | select(.expired | not) | select(.workflow_run.head_repository_id == .workflow_run.repository_id) | [.id, .digest, .workflow_run.head_sha] | @tsv' \
    2>&1) || miss "Could not look up build outputs; the job needs actions: read. $hits" warning
  [ -n "$hits" ] || miss "No build output is stored for tree $TREE."

  stage=$(mktemp -d "$RUNNER_TEMP/build-output.XXXXXX")
  while IFS=$'\t' read -r id digest sha; do
    [ "$(gh api "repos/$GITHUB_REPOSITORY/commits/$sha" --jq .commit.tree.sha 2>/dev/null </dev/null)" = "$TREE" ] || continue
    gh api "repos/$GITHUB_REPOSITORY/actions/artifacts/$id/zip" > "$stage/artifact.zip" </dev/null || continue
    [ "sha256:$(sha256sum < "$stage/artifact.zip" | cut -d' ' -f1)" = "$digest" ] || continue
    unzip -qo "$stage/artifact.zip" "$ARCHIVE" -d "$stage" || continue
    mkdir -p "$stage/files"
    tar -xzf "$stage/$ARCHIVE" -C "$stage/files" -- "${paths[@]}" || continue
    cp -R "$stage/files/." . || { echo "::error::Could not write the build output"; exit 1; }
    rm -rf "$stage"
    echo "restored=true" >> "$GITHUB_OUTPUT"
    echo "::notice::Restored the build output that commit $sha made for tree $TREE."
    return
  done <<< "$hits"
  miss "No stored build output for tree $TREE could be verified." warning
}

case "${1:-}" in
  pack) pack ;;
  restore) restore ;;
  *) echo "usage: build-output.sh pack|restore" >&2; exit 2 ;;
esac
