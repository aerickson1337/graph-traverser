# Notes for agents

How to build, test and release is in the README, under Develop. This file holds what
the README does not.

## A test binary for the owner to try a branch

Run the branch as a plain binary on the LAN, not the Docker images or `demo/`, which are
slow to rebuild. Name it after the pull request (`pr7` here); viewers on ports 8190 and
up, the database on 18190 and up, so several can run side by side.

```sh
# Once: the database with the example graphs. Needs examples/datasets/fetch.sh run once.
d=$PWD/examples/datasets
docker run -d --name gt-pr7-gremlin -m 1500m -e JAVA_OPTIONS='-Xms256m -Xmx1g' -p 127.0.0.1:18190:8182 \
  -v $d/data:/datasets:ro -v $d/load.groovy:/opt/gremlin-server/scripts/empty-sample.groovy:ro \
  -v $d/gremlin-server.yaml:/opt/gremlin-server/conf/datasets.yaml:ro \
  -v $d/graph.properties:/opt/gremlin-server/conf/datasets.properties:ro \
  tinkerpop/gremlin-server:3.7.4 bin/gremlin-server.sh conf/datasets.yaml

# After every change: build (the UI is embedded), then restart the viewers detached, on
# the LAN address, which the owner can reach. Not pkill -f: it matches your own shell.
make web && CGO_ENABLED=0 go build -trimpath -o .build/pr7-viewer.new . && mv .build/pr7-viewer.new .build/pr7-viewer
pkill -x pr7-viewer; ip=$(hostname -I | cut -d' ' -f1)
for s in air_routes_small:8190 northwind:8191; do  # also air_routes, grateful_dead, modern
  setsid nohup .build/pr7-viewer -url ws://127.0.0.1:18190/gremlin -source ${s%:*} \
    -caption name,code -listen $ip:${s#*:} > /tmp/pr7-${s#*:}.log 2>&1 < /dev/null &
done
```

`curl -s http://$ip:8191/ | grep -o 'index-[^"]*\.js'` should name the same file as
`web/dist/index.html`. Give the owner the URL, and tell them to reload with Ctrl+Shift+R.

`ss -ltnp | grep ':819'` finds viewers another session started. `docker restart
gt-pr7-gremlin` brings the original data back. Once the branch is merged, run
`pkill -x pr7-viewer` and `docker rm -f gt-pr7-gremlin`.
