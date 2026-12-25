#!/usr/bin/env bash
# Prints a release's notes, made from the commit messages. Both release workflows use
# it, so Gitea and GitHub say the same. The program is in scripts/release-notes.
#
#   scripts/release-notes.sh v0.2.0                  the notes of a release
#   scripts/release-notes.sh --check origin/main     whether this branch's messages will do
#   scripts/release-notes.sh --check-message FILE    whether one message has a good title
set -euo pipefail
tool=$(cd "$(dirname "$0")/.." && pwd)
exec go run "$tool/scripts/release-notes" "$@"
