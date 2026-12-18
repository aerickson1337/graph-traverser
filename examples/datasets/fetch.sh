#!/bin/sh
# Downloads the example datasets into data/, each with its license, and checks every
# file against the checksum it had when it was pinned here. They belong to their
# authors and are not part of this repository.
set -eu
cd "$(dirname "$0")"
mkdir -p data/licenses

sha256() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }

fetch() { # <url> <file in data/> <sha256>
  curl -fsSL "$1" -o "data/$2.part"
  [ "$(sha256 "data/$2.part")" = "$3" ] || { rm -f "data/$2.part"; echo "$2: not the file that was pinned" >&2; exit 1; }
  mv "data/$2.part" "data/$2"
}

# Airports and routes, from the book Practical Gremlin. Apache 2.0.
air=https://raw.githubusercontent.com/krlawrence/graph/ccbe3d53f2d9982b5fa9ef16715485c2bd3a0cf5
fetch "$air/sample-data/air-routes-latest.graphml" air-routes.graphml 4776d39104b69986b94253bd38550d2348d6c14088307d93a635eaf31d54e505
fetch "$air/sample-data/air-routes-small-latest.graphml" air-routes-small.graphml 25f827a2c32d066da3edd610df35f71e0f85b916cc9e757d09533164b68fe7a2
fetch "$air/LICENSE" licenses/air-routes.txt cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30

# Microsoft's Northwind shop, as a script for SQL Server. MIT.
northwind=https://raw.githubusercontent.com/microsoft/sql-server-samples/f0c567a6bd948c94685f3b7fbe6fedbebfe1c883
fetch "$northwind/samples/databases/northwind-pubs/instnwnd.sql" northwind.sql 3cc62b3fca6d244a47dbde698b809331e4f85988a0685b2b370717d431e94871
fetch "$northwind/license.txt" licenses/northwind.txt 201f3705979e932c92cd3c6ddbddf4dc3c71dcc5a82089a1e4018227cfe1cf09

# Grateful Dead and TinkerPop's small example come with Gremlin Server. Apache 2.0.
ls -lh data data/licenses
