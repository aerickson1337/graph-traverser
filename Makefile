# `make check` is the gate: the pre-commit hook and CI run the same target.
SHELL := bash
.SHELLFLAGS := -eu -o pipefail -c

# The pinned one for this project, if it is installed there (a shared ~/go/bin can hold
# another build), and else the one on PATH, as in CI.
GOLANGCI_LINT ?= $(or $(wildcard $(HOME)/.local/share/graph-traverser-tools/bin/golangci-lint),golangci-lint)
VERSION       ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
# Caps memory on a host that has the `capped` wrapper, and does nothing elsewhere.
CAPPED        := $(if $(shell command -v capped),CAP=3G capped)

.PHONY: build web web-check api image release release-notes check lint lint-fix test test-ui test-live test-e2e dev hooks licenses
.PHONY: docs docs-lan docs-build docs-install docs-check docs-shots

build:
	CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X main.version=$(VERSION)" -o graph-traverser .

# The browser UI, into web/dist, which is committed and which the binary embeds.
web: node_modules
	npm run --silent build

# Fails if web/dist is not what the sources build to.
web-check: node_modules
	rm -rf .build/dist
	npx vite build --outDir ../.build/dist --emptyOutDir --logLevel warn
	diff -r .build/dist web/dist >/dev/null || { echo "web/dist is out of date: run make web" >&2; exit 1; }

# After a change to what the API sends: the TypeScript types of it, in web/src/api.gen.ts.
api:
	go test ./internal/server -run TestAPITypes -update

# The release files, into .build/release: a binary for each platform, and SHA256SUMS.
release:
	scripts/release.sh $(VERSION)

# The notes of the next release, from the commits since the last one. Of an older one:
# make release-notes TAG=v0.10.0
TAG ?= HEAD
release-notes:
	@scripts/release-notes.sh $(TAG)

image:
	docker build --build-arg VERSION=$(VERSION) -t graph-traverser .

check: lint test web-check
	scripts/go-licenses.sh check

# After a change to go.mod: the licenses of the Go modules, which the binary carries.
licenses:
	scripts/go-licenses.sh

lint: node_modules
	$(CAPPED) $(GOLANGCI_LINT) run ./...
	npm run --silent typecheck
	npm run --silent lint

lint-fix: node_modules
	$(CAPPED) $(GOLANGCI_LINT) run --fix ./...
	npx eslint --fix .

test:
	$(CAPPED) go test -p 2 ./...
	cd examples/neptune && go vet . && $(CAPPED) go test .  # a module of its own, for the AWS SDK
	npm test --silent

# The UI in the Chrome that is installed, against a stand-in for the server.
test-ui: web
	$(CAPPED) npm run --silent test:ui

# These EMPTY the graph at GRAPH_TRAVERSER_TEST_URL. Point it at a throwaway server.
NEEDS_SERVER = @test -n "$$GRAPH_TRAVERSER_TEST_URL" || { echo "Set GRAPH_TRAVERSER_TEST_URL to a server whose graph may be emptied."; exit 1; }

test-live:
	$(NEEDS_SERVER)
	$(CAPPED) go test -count=1 -p 2 ./...

# What a person does, from the browser to the database and back.
test-e2e: web
	$(NEEDS_SERVER)
	go build -o .build/graph-traverser .
	go build -o .build/embed ./examples/embed
	$(CAPPED) npm run --silent test:e2e

# Serves web/ with live reload, with the API of the viewer at GRAPH_TRAVERSER_DEV.
dev: node_modules
	npm run dev

hooks:
	git config core.hooksPath .githooks

node_modules: package-lock.json
	npm ci --no-fund --no-audit
	touch node_modules

# ---------------------------------------------------------------------------
# The documentation site (Zensical, docs/): docs/about/building-the-docs.md.
#
#   make docs        serve on this machine only    http://127.0.0.1:8000
#   make docs-lan    serve on every interface, for other machines on the network
#   make docs-build  build into site/: strict, a broken link fails
#   make docs-check  docs-build, the pictures, and the tutorial's Go program
#   make docs-shots  draw the pictures and clips again from the real app
#
# DOCS_PORT=8001 make docs-lan picks another port.

DOCS_VENV ?= $(HOME)/.local/share/graph-traverser-docs-tools/venv
DOCS_PORT ?= 8000
ZENSICAL  := $(DOCS_VENV)/bin/zensical

# Installs the pinned Zensical outside the repository, only when it is missing:
# run `make docs-install` after docs/requirements.txt changes its pin.
$(ZENSICAL):
	$(MAKE) docs-install

docs-install:
	test -x $(DOCS_VENV)/bin/python || uv venv $(DOCS_VENV)
	uv pip install --python $(DOCS_VENV)/bin/python -r docs/requirements.txt

docs: $(ZENSICAL)
	$(ZENSICAL) serve -a 127.0.0.1:$(DOCS_PORT)

# The dev server has no login and no TLS: whoever can reach this host can read the docs.
docs-lan: $(ZENSICAL)
	@for ip in $$(hostname -I 2>/dev/null); do case $$ip in *:*) ;; *) echo "  http://$$ip:$(DOCS_PORT)/";; esac; done
	$(ZENSICAL) serve -a 0.0.0.0:$(DOCS_PORT)

docs-build: $(ZENSICAL)
	$(ZENSICAL) build --clean

docs-check: docs-build
	node scripts/docs-check.mjs
	cd docs/examples/graph-admin && go vet . && go build -o /dev/null .
	$(CAPPED) npm run --silent test:docs

# Needs Docker, ffmpeg and Chrome, and examples/datasets/fetch.sh run once.
docs-shots: node_modules
	scripts/docs-shots/run.sh
