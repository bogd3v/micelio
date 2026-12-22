#!/usr/bin/env bash
# theme-lock-pr.sh <body file>: opens or updates `chore(themes): raise the lock` from chore/theme-lock when
# themes.lock.json differs from the checkout of main; does nothing otherwise (theme-lock.yml, #1022).
# Needs GH_TOKEN and APP_SLUG, both of the Micelio bot's token. Never merges and never pushes to main.
set -euo pipefail

body_file=${1:?usage: theme-lock-pr.sh <body file>}
branch=chore/theme-lock
title='chore(themes): raise the lock'

changes=$(git status --porcelain -- themes.lock.json)
if [ -z "$changes" ]; then
  echo "themes.lock.json did not change: nothing to open."
  exit 0
fi

gh auth setup-git
bot_id=$(gh api "/users/${APP_SLUG}[bot]" --jq .id)
git config user.name "${APP_SLUG}[bot]"
git config user.email "${bot_id}+${APP_SLUG}[bot]@users.noreply.github.com"

# The branch is made again from the checkout of main, so it only ever holds this one commit
git switch --quiet -C "$branch"
git add themes.lock.json
git commit --quiet -m "$title" -- themes.lock.json
git push --quiet --force origin "$branch"

body="Raises \`themes.lock.json\` to the newest versions this core can install. The checks of this pull request are those of any change to the lock. The maintainer merges it or closes it, and nobody pushes to \`$branch\`: the next run makes the branch again from \`main\`.

$(cat "$body_file")"
# `--head` also matches a branch of the same name in a fork, which is not the pull request of this branch
existing=$(gh pr list --head "$branch" --base main --state open --json number,isCrossRepository --jq '[.[] | select(.isCrossRepository | not)][0].number // empty')
if [ -n "$existing" ]; then
  gh pr edit "$existing" --title "$title" --body "$body"
  echo "Updated #$existing"
else
  gh pr create --base main --head "$branch" --title "$title" --body "$body"
fi
