# Notes for agents

How to build, test and release is in the README, under Develop. This file holds what
the README does not.

## A test binary for the owner to try a branch

When the owner wants to click through a change before it is merged, run the branch as a
plain binary on the LAN, against example data. It takes seconds to rebuild, unlike the
images in `docker-compose.yml` and `examples/datasets/` (ports 8183 to 8188), and unlike
`demo/`, which is too heavy for this.

Name everything after the pull request, here `pr7`, and use ports 8190 and up for the
viewers and 18190 and up for the database, so several can run side by side.

1. **The database**, once: a Gremlin Server with the example graphs. It needs
   `examples/datasets/fetch.sh` to have been run once, which fills
   `examples/datasets/data/`.

   ```sh
   d=$PWD/examples/datasets
   docker run -d --name gt-pr7-gremlin -m 1500m -e JAVA_OPTIONS='-Xms256m -Xmx1g' \
     -p 127.0.0.1:18190:8182 \
     -v $d/data:/datasets:ro \
     -v $d/load.groovy:/opt/gremlin-server/scripts/empty-sample.groovy:ro \
     -v $d/gremlin-server.yaml:/opt/gremlin-server/conf/datasets.yaml:ro \
     -v $d/graph.properties:/opt/gremlin-server/conf/datasets.properties:ro \
     tinkerpop/gremlin-server:3.7.4 bin/gremlin-server.sh conf/datasets.yaml
   ```

2. **The binary.** The UI is embedded, so build `web/dist` first. Build to a new file
   and move it over, since the old one may be running.

   ```sh
   make web
   CGO_ENABLED=0 go build -trimpath -o .build/pr7-viewer.new . && mv .build/pr7-viewer.new .build/pr7-viewer
   ```

3. **Run it**, one viewer per graph, detached so it outlives the session. Listen on the
   LAN address, not 0.0.0.0, and not 127.0.0.1, which the owner cannot reach.
   The sources are `air_routes_small`, `air_routes`, `northwind`, `grateful_dead` and
   `modern`.

   ```sh
   ip=$(hostname -I | cut -d' ' -f1)
   for s in air_routes_small:8190 northwind:8191; do
     setsid nohup .build/pr7-viewer -url ws://127.0.0.1:18190/gremlin -source ${s%:*} \
       -caption name,code -listen $ip:${s#*:} > /tmp/pr7-${s#*:}.log 2>&1 < /dev/null &
   done
   ```

   Check it with `curl -s http://$ip:8191/ | grep -o 'index-[^"]*\.js'`, which should
   name the same file as `web/dist/index.html`. Tell the owner the URL, and to reload
   with Ctrl+Shift+R.

**After a change**, rebuild (step 2), stop the viewers with `pkill -f .build/pr7-viewer`,
and start them again (step 3). The database keeps running, with whatever the owner
changed in it; `docker restart gt-pr7-gremlin` brings the original data back.

**To find one** another session started: `ss -ltnp | grep ':819'` shows the viewers,
and `ps -o args -p <pid>` how each was started.

**When the branch is merged**, `pkill -f .build/pr7-viewer` and `docker rm -f gt-pr7-gremlin`.
