#!/usr/bin/env bash
# Prints a release's notes: the commits since the tag before it, oldest last, and how
# to check a download. Both release workflows use it, so Gitea and GitHub say the same.
#
#   scripts/release-notes.sh v0.2.0
set -euo pipefail

tag=${1:?usage: scripts/release-notes.sh <tag>}
prev=$(git describe --tags --abbrev=0 "$tag^" 2>/dev/null || true)

echo "## Changes"
echo
git log --no-merges --format='- %s' ${prev:+"$prev.."}"$tag"
echo
echo "## Checking a download"
echo
echo 'The same commit and Go version build the same bytes (`make release`).'
echo
echo '```sh'
echo 'sha256sum -c --ignore-missing SHA256SUMS'
echo '```'
