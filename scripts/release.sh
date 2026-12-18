#!/usr/bin/env bash
# Builds the release files into .build/release: one binary per platform (the UI and the
# licenses are inside it), tar.gz for Linux and macOS so the executable bit survives, a
# bare .exe for Windows, and SHA256SUMS. The same commit and Go version build the same
# bytes, so anyone can check a release against the source.
#
#   scripts/release.sh v0.1.0
set -euo pipefail

version=${1:?usage: scripts/release.sh <version>}
out=.build/release
platforms=(linux/amd64 linux/arm64 darwin/amd64 darwin/arm64 windows/amd64 windows/arm64)

rm -rf "$out"
mkdir -p "$out/tmp"
# The commit's time, for the archives' file times.
when=$(git log -1 --format=%cI 2>/dev/null || date -u +%FT%TZ)

for p in "${platforms[@]}"; do
	os=${p%/*} arch=${p#*/}
	name=graph-traverser_${version}_${os}_${arch}
	exe=graph-traverser
	[[ $os == windows ]] && exe+=.exe
	dir=$out/tmp/$name
	mkdir -p "$dir"
	CGO_ENABLED=0 GOOS=$os GOARCH=$arch go build -trimpath \
		-ldflags "-s -w -buildid= -X main.version=$version" -o "$dir/$exe" .
	if [[ $os == windows ]]; then
		mv "$dir/$exe" "$out/$name.exe"
	else
		cp LICENSE README.md "$dir/"
		tar -C "$out/tmp" --sort=name --owner=0 --group=0 --numeric-owner \
			--mtime="$when" -cf - "$name" | gzip -n9 >"$out/$name.tar.gz"
	fi
done

rm -rf "$out/tmp"
(cd "$out" && sha256sum -- * >SHA256SUMS)
cat "$out/SHA256SUMS"
