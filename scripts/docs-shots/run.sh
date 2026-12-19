#!/usr/bin/env bash
# Draws the pictures and clips of the docs from the real app: `make docs-shots`.
#
# It starts two throwaway Gremlin Servers in Docker (the example datasets, and an
# empty one), builds the viewer from this checkout, starts one viewer for each
# graph, and has Chrome take each picture in the light and the dark theme
# (scripts/docs-shots/shots.mjs). Everything it started is stopped and removed
# when it ends, also when it fails.
#
#   scripts/docs-shots/run.sh              every picture and clip
#   scripts/docs-shots/run.sh first-look   only the scenes whose name contains this
#
# Needs Docker, Go, Node with `npm ci` done, ffmpeg with libwebp and libvpx-vp9,
# and Chrome (or CHROME_PATH). The datasets must be downloaded once:
# examples/datasets/fetch.sh. DOCS_SHOTS_PORT (default 18400) is the first of the
# ports it uses on 127.0.0.1.
set -euo pipefail
cd "$(dirname "$0")/../.."

data=$PWD/examples/datasets
[[ -f $data/data/air-routes-small.graphml ]] || { echo "docs-shots: run examples/datasets/fetch.sh first" >&2; exit 1; }
for tool in docker go node ffmpeg; do
  command -v "$tool" >/dev/null || { echo "docs-shots: $tool is not installed" >&2; exit 1; }
done

base=${DOCS_SHOTS_PORT:-18400}
name=gt-docs-shots
pids=()
cleanup() {
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  docker rm -f "$name-datasets" "$name-plain" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "docs-shots: starting two Gremlin Servers"
docker rm -f "$name-datasets" "$name-plain" >/dev/null 2>&1 || true
docker run -d --name "$name-datasets" --entrypoint '' -m 1500m -e JAVA_OPTIONS='-Xms256m -Xmx1g' \
  -p "127.0.0.1:$base:8182" \
  -v "$data/data:/datasets:ro" -v "$data/load.groovy:/opt/gremlin-server/scripts/empty-sample.groovy:ro" \
  -v "$data/gremlin-server.yaml:/opt/gremlin-server/conf/datasets.yaml:ro" \
  -v "$data/graph.properties:/opt/gremlin-server/conf/datasets.properties:ro" \
  tinkerpop/gremlin-server:3.7.4 bin/gremlin-server.sh conf/datasets.yaml >/dev/null
docker run -d --name "$name-plain" -m 1g -e JAVA_OPTIONS='-Xms128m -Xmx512m' \
  -p "127.0.0.1:$((base + 1)):8182" tinkerpop/gremlin-server:3.7.4 >/dev/null

echo "docs-shots: building the viewer"
mkdir -p .build
CGO_ENABLED=0 go build -trimpath -o .build/docs-shots-viewer .

# name, port, flags. The captions are those of examples/datasets.
viewers=(
  "northwind   $((base + 10)) -url ws://127.0.0.1:$base/gremlin -source northwind -caption name,code"
  "modern      $((base + 11)) -url ws://127.0.0.1:$base/gremlin -source modern -caption name,code"
  "airsmall    $((base + 12)) -url ws://127.0.0.1:$base/gremlin -source air_routes_small -caption name,code"
  "air         $((base + 13)) -url ws://127.0.0.1:$base/gremlin -source air_routes -caption name,code"
  "dead        $((base + 14)) -url ws://127.0.0.1:$base/gremlin -source grateful_dead -caption name,code"
  "plain       $((base + 15)) -url ws://127.0.0.1:$((base + 1))/gremlin -caption name"
  "readonly    $((base + 16)) -url ws://127.0.0.1:$base/gremlin -source northwind -caption name,code -read-only"
)
for v in "${viewers[@]}"; do
  read -r vname port flags <<<"$v"
  # shellcheck disable=SC2086 # the flags are words
  .build/docs-shots-viewer $flags -listen "127.0.0.1:$port" >"/tmp/$name-$vname.log" 2>&1 &
  pids+=("$!")
  export "DOCS_SHOTS_${vname^^}=http://127.0.0.1:$port"
done

echo "docs-shots: waiting for the graphs to load"
for v in "${viewers[@]}"; do
  read -r vname port _ <<<"$v"
  for _ in $(seq 1 120); do
    curl -fs "http://127.0.0.1:$port/api/info" 2>/dev/null | grep -q '"connected":true' && break
    sleep 2
  done
  curl -fs "http://127.0.0.1:$port/api/info" | grep -q '"connected":true' \
    || { echo "docs-shots: the $vname viewer cannot reach its database" >&2; exit 1; }
done

node scripts/docs-shots/shots.mjs "$@"
