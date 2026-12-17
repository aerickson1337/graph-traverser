# Gremlin Server with the example datasets inside. Built by docker-compose.yml,
# with examples/datasets as its context.
FROM alpine:3.22 AS data
RUN apk add --no-cache curl
WORKDIR /datasets
COPY fetch.sh .
RUN ./fetch.sh

FROM tinkerpop/gremlin-server:3.7.4
COPY --from=data /datasets/data /datasets
COPY load.groovy scripts/empty-sample.groovy
COPY --from=demo gremlin-server.yaml conf/demo.yaml
COPY --from=demo graph.properties conf/demo.properties
ENTRYPOINT []
CMD ["bin/gremlin-server.sh", "conf/demo.yaml"]
