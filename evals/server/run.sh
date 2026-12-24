#!/bin/sh
# Starts the database of the course, on this machine only, and waits until it answers.
# Its port is 18282, or the first argument: one server for each run at the same time.
# docker stop gt-course-18282 stops it, and nothing is left of it.
set -eu
cd "$(dirname "$0")"
port=${1:-18282}
docker run -d --rm --name "gt-course-$port" --entrypoint '' -m 900m -e JAVA_OPTIONS='-Xms128m -Xmx512m' -p "127.0.0.1:$port:8182" \
	-v "$PWD/course.groovy:/opt/gremlin-server/scripts/course.groovy:ro" \
	-v "$PWD/gremlin-server.yaml:/opt/gremlin-server/conf/course.yaml:ro" \
	-v "$PWD/graph.properties:/opt/gremlin-server/conf/course.properties:ro" \
	-v "$PWD/graph-tx.properties:/opt/gremlin-server/conf/course-tx.properties:ro" \
	tinkerpop/gremlin-server:3.7.4 bin/gremlin-server.sh conf/course.yaml >/dev/null
for _ in $(seq 60); do
	docker logs "gt-course-$port" 2>&1 | grep -q 'Channel started' && { echo "ws://127.0.0.1:$port/gremlin"; exit 0; }
	sleep 1
done
docker logs "gt-course-$port" >&2
exit 1
