# Gremlin Server with the example datasets inside, one graph and traversal source
# each, in memory: a restart brings the original data back. docker-compose.yml here
# builds it, and so does the demo's, which only adds limits.
FROM alpine:3.22 AS data
RUN apk add --no-cache curl
WORKDIR /datasets
COPY fetch.sh .
RUN ./fetch.sh

FROM tinkerpop/gremlin-server:3.7.4
COPY --from=data /datasets/data /datasets
COPY load.groovy scripts/empty-sample.groovy
COPY gremlin-server.yaml conf/datasets.yaml
COPY graph.properties conf/datasets.properties
ENTRYPOINT []
CMD ["bin/gremlin-server.sh", "conf/datasets.yaml"]
