# One container with both. Build the viewer first: docker build -t graph-traverser .
# To use your own configuration, add your COPY lines for conf/ here.
FROM tinkerpop/gremlin-server:3.7.4
COPY --from=graph-traverser /graph-traverser /usr/local/bin/graph-traverser
ENV GRAPH_TRAVERSER_LISTEN=0.0.0.0:8183
EXPOSE 8182 8183
# The viewer starts Gremlin Server, passes signals on, and exits when it does.
ENTRYPOINT ["graph-traverser", "--", "/docker-entrypoint.sh"]
CMD ["conf/gremlin-server.yaml"]
