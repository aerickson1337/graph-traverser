#!/usr/bin/env bash
# The files in web/vendor that come from others: where each one came from, and its
# checksum. They are used as published, unchanged.
#   scripts/vendor.sh          download them all again, and check them
#   scripts/vendor.sh check    only check the files that are there (no network)
# To update one, change its line, run the script, and update LICENSES.txt.
set -euo pipefail
cd "$(dirname "$0")/../web/vendor"

npm=https://cdn.jsdelivr.net/npm
files=( # <file> <url> <sha256>
  cytoscape.min.js "$npm/cytoscape@3.35.1/dist/cytoscape.min.js" 01f8eb13651e2ab576d59b3757006707a916e460828707de37a34b40b7a0ff06
  layout-base.js "$npm/layout-base@2.0.1/layout-base.js" ec15ab5df9af3f20708f4faab994accf91cda71848cd5bb10a23432cc50b6745
  cose-base.js "$npm/cose-base@2.2.0/cose-base.js" 7cae9509bd36235a63a85e71c8d9fa2cd0bc1d0c1ecc5b5a737976f39d040ddf
  cytoscape-fcose.js "$npm/cytoscape-fcose@2.2.0/cytoscape-fcose.js" 4b1cab218d74996aa59cd8473f9239cc6398b8c1774d84d7e59ad9a68959cb57
  fonts/space-grotesk-latin.woff2 "$npm/@fontsource-variable/space-grotesk@5.3.1/files/space-grotesk-latin-wght-normal.woff2" 0640890476fc1198ab4de571fb658de443c4d85b66466ec09534a8737ab1ce9d
  fonts/space-grotesk-latin-ext.woff2 "$npm/@fontsource-variable/space-grotesk@5.3.1/files/space-grotesk-latin-ext-wght-normal.woff2" 952dddb45d2f96f71cbf3b7f510b24379afc3c89ea02fcf89d377b45d62c0166
  fonts/jetbrains-mono-latin.woff2 "$npm/@fontsource-variable/jetbrains-mono@5.3.1/files/jetbrains-mono-latin-wght-normal.woff2" 18be452724bfdc236c074ca94a249a7f41a86752c7d04ab258ce9ed5651f6a7e
  fonts/jetbrains-mono-latin-ext.woff2 "$npm/@fontsource-variable/jetbrains-mono@5.3.1/files/jetbrains-mono-latin-ext-wght-normal.woff2" 79bfdab9ba467e26eea4122e6f2567e188dd8a09a8c730d501fc487c4ab99c6e
)

sha256() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }

case "${1:-}" in
  '') download=1 ;;
  check) download= ;;
  *) echo "usage: $0 [check]" >&2; exit 2 ;;
esac
for ((i = 0; i < ${#files[@]}; i += 3)); do
  file=${files[i]} url=${files[i + 1]} sum=${files[i + 2]}
  if [ -n "$download" ]; then
    curl -fsSL "$url" -o "$file.part"
    [ "$(sha256 "$file.part")" = "$sum" ] || { rm -f "$file.part"; echo "$file: not the file that was pinned" >&2; exit 1; }
    mv "$file.part" "$file"
  else
    [ "$(sha256 "$file")" = "$sum" ] || { echo "web/vendor/$file was changed: the vendored files are used as published" >&2; exit 1; }
  fi
done
