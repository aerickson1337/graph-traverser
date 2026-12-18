# The build runs on the builder's own platform and cross-compiles, so an arm64 image
# builds on amd64 without emulation.
FROM --platform=$BUILDPLATFORM golang:1.27.5-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
# The UI is built and committed in web/dist, so this needs no Node.
COPY . .
ARG VERSION=dev
ARG TARGETOS TARGETARCH
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags "-s -w -X main.version=$VERSION" -o /graph-traverser .

FROM scratch
# The binary, with its licenses inside (`graph-traverser licenses`), and Alpine's
# certificate list (Mozilla's, MPL 2.0) for wss:// servers.
LABEL org.opencontainers.image.licenses="MIT"
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=build /graph-traverser /graph-traverser
USER 65532:65532
# Inside a container, 127.0.0.1 would be out of reach. Publish the port to
# 127.0.0.1 on the host instead: the viewer has no login.
ENV GRAPH_TRAVERSER_LISTEN=0.0.0.0:8183
EXPOSE 8183
HEALTHCHECK --interval=10s --timeout=4s CMD ["/graph-traverser", "healthcheck"]
ENTRYPOINT ["/graph-traverser"]
