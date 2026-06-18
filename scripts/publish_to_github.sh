#!/usr/bin/env bash
# publish_to_github.sh — push this repo to the configured GitHub remote.
#
# Required: GITHUB_TOKEN env var with `repo` scope. The repo itself must
# already exist on GitHub (this script does NOT create it — create it
# separately via the web UI or with: gh repo create icemellow-me/unified-captcha-plugin --public)
#
# Usage:
#   GITHUB_TOKEN=ghp_xxx bash scripts/publish_to_github.sh
#
# Will refuse to operate if:
#   - GITHUB_TOKEN is unset
#   - any pending edits exist (run `git status` first)
#   - there's no git remote named `origin`

set -euo pipefail

: "${GITHUB_TOKEN:?GITHUB_TOKEN env var is required (provide a token with repo scope)}"

REPO_ROOT="$(git rev-parse --show-toplevel)"

# Add token to remote URL temporarily, push, then strip it back.
ORIGIN_URL=$(git remote get-url origin)
if [[ "$ORIGIN_URL" == https*github* ]]; then
  AUTHED_URL=$(echo "$ORIGIN_URL" | sed -E "s#https://#https://x-access-token:${GITHUB_TOKEN}@#")
else
  echo "Refusing to touch a non-HTTPS-GitHub origin: $ORIGIN_URL"
  exit 1
fi

# Sanity: refuse to push if there are uncommitted changes
if [ -n "$(git status --porcelain)" ]; then
  echo "Working tree is dirty — commit your changes first:"
  git status --short
  exit 1
fi

CURRENT_BRANCH=$(git symbolic-ref --short HEAD)

echo "Pushing branch '$CURRENT_BRANCH' to origin ..."
git push "$AUTHED_URL" "$CURRENT_BRANCH"

echo "Pushing tag list ..."
git push "$AUTHED_URL" --tags || echo "(no tags yet — that's fine)"

echo
echo "✓ Pushed to $ORIGIN_URL"
