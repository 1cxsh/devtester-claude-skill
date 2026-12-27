#!/usr/bin/env bash
# Saves the state of a project, so that what each critic changed can be seen and undone.
#
#   bash snapshot.sh <project folder> <work folder> <label>
#
# Each snapshot is a commit, tagged with its label, in a git repository of its own:
# <work folder>/history.git. The project's own git repository, if it has one, is never touched.
set -euo pipefail

if [ $# -ne 3 ]; then
  echo "usage: bash snapshot.sh <project folder> <work folder> <label>" >&2
  exit 2
fi

project=$(cd "$1" && pwd)
mkdir -p "$2"
work=$(cd "$2" && pwd)
case "$work" in "$project"|"$project"/*)
  rmdir "$work" 2> /dev/null || true
  echo "The work folder has to be outside the project folder." >&2
  exit 2
esac

repo=$work/history.git
history() { git --git-dir="$repo" --work-tree="$project" "$@"; }

if [ ! -d "$repo" ]; then
  git init --quiet --bare "$repo"
  history config user.name devtester
  history config user.email devtester@localhost
  # The user's global git settings must not sign, check or convert anything here.
  history config commit.gpgsign false
  history config core.hooksPath "$repo/hooks"
  history config core.autocrlf false
  history config core.longpaths true
  history config core.quotePath false
  mkdir -p "$repo/info"
  echo '* -text -filter' > "$repo/info/attributes"
  printf '%s\n' 'node_modules/' '.venv/' > "$repo/info/exclude"
fi

history add --all --ignore-errors || echo "Warning: the files named above could not be saved." >&2
history commit --quiet --allow-empty -m "$3"
history tag --force "$3" > /dev/null
history show --stat --stat-count=30 --format="Saved as '%s'" HEAD
