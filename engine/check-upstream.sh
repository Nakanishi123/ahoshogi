#!/usr/bin/env bash
# Reject an absent or mismatched submodule rather than silently building a different engine.
set -euo pipefail
cd "$(dirname "$0")/.."
path="engine/$1/upstream"
expected="$(git rev-parse ":$path")"
if [[ ! -f "$path/.git" && ! -d "$path/.git" ]] ||
   [[ "$(git -C "$path" rev-parse HEAD 2>/dev/null)" != "$expected" ]]; then
  echo "Initialize the pinned engine with: git submodule update --init $path" >&2
  exit 1
fi
printf '%s\n' "$expected"
