#!/bin/bash
set -euo pipefail

# Uploads screenshots for a pull request description to the orphan
# `pr-screenshots` branch (never merged), using the GitHub API through gh,
# and prints one Markdown image per file, pinned to the upload commit.
#
# Usage: scripts/pr_screenshots.sh <pr-number> <screenshot.png>...

: "${1:?Usage: scripts/pr_screenshots.sh <pr-number> <screenshot.png>...}"
PR="$1"
shift
if [ "$#" -eq 0 ]; then
  echo "No screenshots given" >&2
  exit 1
fi

REPO="$(gh repo view --json nameWithOwner --jq .nameWithOwner)"
BRANCH="pr-screenshots"

if ! gh api "repos/$REPO/branches/$BRANCH" --silent 2>/dev/null; then
  echo "Creating the orphan $BRANCH branch..." >&2
  readme="Screenshots for pull request descriptions, uploaded by scripts/pr_screenshots.sh. Never merged."
  blob="$(jq -n --arg content "$readme" '{content: $content, encoding: "utf-8"}' |
    gh api "repos/$REPO/git/blobs" --input - --jq .sha)"
  tree="$(jq -n --arg sha "$blob" '{tree: [{path: "README.md", mode: "100644", type: "blob", sha: $sha}]}' |
    gh api "repos/$REPO/git/trees" --input - --jq .sha)"
  commit="$(jq -n --arg tree "$tree" --arg message "Start $BRANCH" '{message: $message, tree: $tree, parents: []}' |
    gh api "repos/$REPO/git/commits" --input - --jq .sha)"
  jq -n --arg sha "$commit" --arg ref "refs/heads/$BRANCH" '{ref: $ref, sha: $sha}' |
    gh api "repos/$REPO/git/refs" --input - --silent
fi

content="$(mktemp)"
trap 'rm -f "$content"' EXIT

for file in "$@"; do
  name="$(basename "$file")"
  path="pr-$PR/$name"
  # Replacing a screenshot needs the sha of the file it replaces.
  existing="$(gh api "repos/$REPO/contents/$path?ref=$BRANCH" --jq .sha 2>/dev/null || true)"
  base64 -w0 "$file" > "$content"
  commit="$(jq -n --rawfile content "$content" --arg message "Screenshot $name for #$PR" \
    --arg branch "$BRANCH" --arg sha "$existing" \
    '{message: $message, content: $content, branch: $branch} + (if $sha == "" then {} else {sha: $sha} end)' |
    gh api -X PUT "repos/$REPO/contents/$path" --input - --jq .commit.sha)"
  echo "![${name%.*}](https://github.com/$REPO/blob/$commit/$path?raw=true)"
done
