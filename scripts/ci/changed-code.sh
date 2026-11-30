#!/usr/bin/env bash
# Says whether a pull request changes more than Markdown, so that the `changes` job of deploy.yml can skip the browser and image jobs
# of one that does not (#1005). The workflow runs the base commit's copy of this file, never the one the pull request brings.
# Usage: changed-code.sh <base commit> <head commit>
# Prints `code=false` only when every file the head changes since it left the base ends in `.md`, and `code=true` otherwise, also
# when it is given no base (a push or a manual run) or git cannot compare the two. One line on stdout, the form `$GITHUB_OUTPUT` takes.
set -euo pipefail

base="${1:-}"
head="${2:-}"
if [ -z "${base}" ] || [ -z "${head}" ]; then
  echo 'code=true'
  exit 0
fi

list="$(mktemp)"
trap 'rm -f "${list}"' EXIT
# Three dots: what the head changes since the merge base, not what the base branch gained meanwhile. --no-renames: a code file renamed
# to `.md` still lists its old name. -z: a name with unusual characters arrives unquoted.
if ! git diff --name-only --no-renames -z "${base}...${head}" -- > "${list}"; then
  echo "::warning::changed-code: cannot compare ${base} and ${head}; every job runs" >&2
  echo 'code=true'
  exit 0
fi

code=false
while IFS= read -r -d '' file; do
  case "${file}" in
    *.md) ;;
    *) code=true ;;
  esac
done < "${list}"
echo "code=${code}"
