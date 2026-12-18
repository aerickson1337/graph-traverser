#!/usr/bin/env bash
# Writes the licenses and notices of the Go modules linked into the binary, which
# their licenses require to come with every copy of it. It goes into web/vendor, so
# it is embedded in the binary and printed by `graph-traverser licenses`.
#   scripts/go-licenses.sh          write web/vendor/GO-LICENSES.txt
#   scripts/go-licenses.sh check    fail if that file is out of date
set -euo pipefail
cd "$(dirname "$0")/.."
out=web/vendor/GO-LICENSES.txt

write() {
  echo "The Go modules built into graph-traverser, with their licenses and notices."
  echo "Made by scripts/go-licenses.sh from go.mod: do not edit."
  printf '\n\n== The Go standard library and runtime: LICENSE\n\n'
  cat "$(go env GOROOT)/LICENSE"
  go list -deps -f '{{with .Module}}{{if not .Main}}{{.Path}} {{.Version}} {{.Dir}}{{end}}{{end}}' . |
    sort -u | while read -r path version dir; do
      files=$(find "$dir" -maxdepth 1 -type f \( -iname 'LICENSE*' -o -iname 'LICENCE*' -o -iname 'COPYING*' -o -iname 'NOTICE*' \) | sort)
      [ -n "$files" ] || { echo "$path has no license file" >&2; exit 1; }
      for f in $files; do
        printf '\n\n== %s %s: %s\n\n' "$path" "$version" "$(basename "$f")"
        cat "$f"
      done
    done
}

case "${1:-}" in
  '') write > "$out.part" && mv "$out.part" "$out" ;;
  check) diff -q <(write) "$out" >/dev/null || { echo "$out is out of date: run scripts/go-licenses.sh" >&2; exit 1; } ;;
  *) echo "usage: $0 [check]" >&2; exit 2 ;;
esac
