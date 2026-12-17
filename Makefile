# `make check` is the gate: the pre-commit hook and CI run the same target.
SHELL := bash
.SHELLFLAGS := -eu -o pipefail -c

GOLANGCI_LINT ?= golangci-lint
VERSION       ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
# Caps memory on a host that has the `capped` wrapper, and does nothing elsewhere.
CAPPED        := $(if $(shell command -v capped),CAP=3G capped)

.PHONY: build image check lint lint-fix test test-browser test-live hooks

build:
	CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X main.version=$(VERSION)" -o graph-traverser .

image:
	docker build --build-arg VERSION=$(VERSION) -t graph-traverser .

check: lint test

lint: node_modules
	$(CAPPED) $(GOLANGCI_LINT) run ./...
	npm run --silent lint

lint-fix: node_modules
	$(CAPPED) $(GOLANGCI_LINT) run --fix ./...
	npx eslint --fix .

test:
	$(CAPPED) go test -p 2 ./...
	npm test --silent

# The UI in the Chrome that is installed. It needs no Gremlin Server.
test-browser: node_modules
	$(CAPPED) npm run --silent test:browser

# EMPTIES the graph at GRAPH_TRAVERSER_TEST_URL. Point it at a throwaway server.
test-live:
	@test -n "$$GRAPH_TRAVERSER_TEST_URL" || { echo "Set GRAPH_TRAVERSER_TEST_URL to a server whose graph may be emptied."; exit 1; }
	$(CAPPED) go test -count=1 -p 2 ./...

hooks:
	git config core.hooksPath .githooks

node_modules: package-lock.json
	npm ci --no-fund --no-audit
	touch node_modules
