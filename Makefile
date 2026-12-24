.PHONY: backend frontend openapi run tidy lint clean deb

BACKEND_SRC := $(shell find web/backend -type f)
FRONTEND_SRC := $(shell find web/frontend -type f ! -path "web/frontend/dist/*" ! -path "web/frontend/node_modules/*")
FRONTEND_STAMP := build/frontend/.stamp
FRONTEND_VERSION_FILE := build/.frontend-version

# the version the top bar shows: a release passes its tag (deb/release.sh sets
# APP_VERSION=vX.Y.Z); any other build is the latest vX.Y.Z tag plus the commit
ifeq ($(origin APP_VERSION),undefined)
APP_VERSION := $(shell git describe --tags --abbrev=0 --match 'v[0-9]*' 2>/dev/null || echo v0.0.0)-$(shell git rev-parse --short HEAD 2>/dev/null || echo unknown)
endif

# keep in sync with backend.db.path in config.yaml
DB_PATH := $(HOME)/office_dev/claufice.db

all: backend frontend

build/claufice: $(BACKEND_SRC)
	@echo "[+] Building backend..."
	mkdir -p build
	cd web/backend && go build -o ../../build/claufice .
	@echo "[✔] Backend build finished"

build/frontend: $(FRONTEND_SRC)
	@echo "[+] Installing frontend deps..."
	cd web/frontend && pnpm install --frozen-lockfile

	@echo "[+] Building frontend..."
	cd web/frontend && VITE_APP_VERSION=$(APP_VERSION) pnpm build

	@echo "[✔] Frontend build finished"
	@rm -rf build/frontend && mkdir -p build/frontend
	@cp -r web/frontend/dist/. build/frontend/
	@touch $(FRONTEND_STAMP)
	@echo "$(APP_VERSION)" > $(FRONTEND_VERSION_FILE)

backend:
	@if [ -f build/claufice ]; then \
		if [ -z "$$(find web/backend -type f -newer build/claufice)" ]; then \
			echo "[✔] backend is up-to-date, no build needed"; \
			exit 0; \
		fi; \
	fi; \
	$(MAKE) build/claufice

frontend:
	@if [ -f $(FRONTEND_STAMP) ] && [ "$$(cat $(FRONTEND_VERSION_FILE) 2>/dev/null)" = "$(APP_VERSION)" ]; then \
		if [ -z "$$(find web/frontend -type f -newer $(FRONTEND_STAMP))" ]; then \
			echo "[✔] frontend is up-to-date, no build needed"; \
			exit 0; \
		fi; \
	fi; \
	$(MAKE) -B build/frontend APP_VERSION=$(APP_VERSION)

openapi:
	@echo "[+] Generating OpenAPI client..."
	cd web && ./openapi-generator-docker.sh
	@echo "[✔] OpenAPI client generated"

run:
	./build/claufice -c config.yaml

tidy:
	cd web/backend && go mod tidy

lint:
	cd web/backend && golangci-lint run

clean:
	rm -rf build pkg
	rm -f $(DB_PATH)

# the .deb of a version: make deb VERSION=v1.2.3 → pkg/claufice_1.2.3_<arch>.deb
deb:
	@test -n "$(VERSION)" || { echo "usage: make deb VERSION=v1.2.3"; exit 1; }
	./deb/release.sh $(VERSION)
