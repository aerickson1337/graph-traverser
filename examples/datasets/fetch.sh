#!/bin/sh
# Downloads the example datasets into data/. They belong to their authors and are
# not part of this repository.
set -eu
cd "$(dirname "$0")"
mkdir -p data/northwind

# Airports and routes, from the book Practical Gremlin (Apache 2.0).
air=https://raw.githubusercontent.com/krlawrence/graph/ccbe3d53f2d9982b5fa9ef16715485c2bd3a0cf5/sample-data
curl -fsSL "$air/air-routes-latest.graphml" -o data/air-routes.graphml
curl -fsSL "$air/air-routes-small-latest.graphml" -o data/air-routes-small.graphml

# Microsoft's Northwind shop, as published by Neo4j (no license stated).
northwind=https://raw.githubusercontent.com/neo4j-graph-examples/northwind/56ee0507d33eecd8ef2a9c960ec967cd432eb57e/import
for f in categories customers employees order-details orders products shippers suppliers; do
  curl -fsSL "$northwind/$f.csv" -o "data/northwind/$f.csv"
done
ls -lh data data/northwind
