# One container with both. To use a viewer built here instead of the released one:
# docker build -t graph-traverser . and COPY --from=graph-traverser.
# To use your own configuration, add your COPY lines for conf/ here.
FROM tinkerpop/gremlin-server:3.7.4
COPY --from=ghcr.io/aerickson1337/graph-traverser /graph-traverser /usr/local/bin/graph-traverser
ENV GRAPH_TRAVERSER_LISTEN=0.0.0.0:8183
EXPOSE 8182 8183
# The viewer starts Gremlin Server, passes signals on, and exits when it does.
ENTRYPOINT ["graph-traverser", "--", "/docker-entrypoint.sh"]
CMD ["conf/gremlin-server.yaml"]
