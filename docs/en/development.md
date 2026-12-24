# Development

English | [繁體中文](../zh/development.md)

Go (gin) backend and React (Vite, TypeScript) frontend. The backend serves both the API under `/api` and the built frontend, so they share one origin. Conventions for code changes are in [CLAUDE.md](../../CLAUDE.md); the product spec and the design notes of each phase are in [claude-office/](../claude-office/README.md).

## Environment

| Tool | Version |
| - | - |
| OS | Ubuntu 25.04 |
| Go | 1.26.2 |
| Node.js | v22.23.3 |
| pnpm | 12.30.1, through corepack, pinned by `packageManager` in `web/frontend/package.json` |
| tmux | 3.2 or later (3.6 used) |
| claude CLI | signed in; only needed to try the office for real (the tests use a fake one) |

Once per machine: `corepack enable pnpm`.

## Build and run from source

```bash
git clone https://github.com/Alonza0314/claufice.git
cd claufice
corepack enable pnpm      # once per machine

make                      # builds ./build/claufice and the web frontend into build/
make run                  # ./build/claufice -c config.yaml
```

Edit [config.yaml](../../config.yaml) before the first run: the sign-in and `jwt.secret` (see [Configuration](./configuration.md)). Then open `http://localhost:<backend.port>` (8889 in `config.yaml`). It keeps apart from an installed office: employees in `~/office_dev` (with the database, `~/office_dev/claufice.db`), its own files in `~/.local/share/claufice-dev`, the `claufice-dev` tmux socket.

## Make

| Task | Command |
| - | - |
| Build backend + frontend (into `build/`) | `make` |
| Backend only / frontend only | `make backend` / `make frontend` |
| Run | `make run` (serves on `backend.port` in `config.yaml`) |
| Regenerate the API client | `make openapi` (runs openapi-generator in Docker) |
| Go modules | `make tidy` |
| Lint the backend | `make lint` |
| Remove `build/` and the database | `make clean` |

Files embedded with `//go:embed` under `web/backend` trigger a rebuild like `.go` files do.

The version under the name in the top bar comes from the build: a release (`deb/release.sh vX.Y.Z`) shows `vX.Y.Z`, any other build shows the latest `vX.Y.Z` tag plus the commit, e.g. `v0.2.1-37ba7ee`. `make frontend` rebuilds when that version changes; `APP_VERSION=... make` sets it by hand.

## Frontend with hot reload

Run the backend (`make backend && make run`), then in `web/frontend`:

```bash
VITE_DEV_API_TARGET=http://localhost:8889 pnpm dev
```

Vite proxies `/api` (WebSockets included) to `VITE_DEV_API_TARGET`, default `http://localhost:8888`; set it to your `backend.port`.

## Project layout

| Path | What |
| - | - |
| `web/openapi.yaml` | The API spec: the single source of truth for every endpoint |
| `web/backend/cmd/` | The `claufice` command (starts the server) |
| `web/backend/internal/api_*.go` | Routes and gin handlers, one file per area (`api_employee.go`, `api_former.go`, `api_hook.go`, ...) |
| `web/backend/internal/employee_ws.go` | The terminal WebSocket |
| `web/backend/internal/processor/` | Business logic (`office.go`: hiring, starting, hooks; `manage.go`: stop, dismiss, rehire, ...) |
| `web/backend/internal/runner/` | The session runner interface and its tmux implementation |
| `web/backend/internal/context/` | State and storage (bbolt) |
| `web/backend/model/` | Request / response structs |
| `web/frontend/src/api/` | Generated typescript-axios client: never edit by hand |
| `web/frontend/src/apiClient.ts` | The `api` instance every page uses (CSRF header, 401 handling) |
| `web/frontend/src/office/` | The shared office watcher: polling, who needs you, notifications |
| `web/frontend/src/page/<name>/` | One folder per page: `office`, `employee` (the seat), `former`, `login` |
| `web/frontend/src/components/` | Shared components (top bar, avatar, status pill, modal, toasts, ...) |
| `config.yaml` | The config for running from source, kept in sync with `web/backend/config/config.go` |
| `docs/` | These documents (`docs/en/`, and in Chinese `docs/zh/`); `docs/claude-office/` holds the spec and phase notes |

## Adding an API

1. Add or change the paths and schemas in `web/openapi.yaml`. Paths behind sign-in get `security: [ { cookieAuth: [] } ]`.
2. Run `make openapi` to regenerate `web/frontend/src/api`.
3. Backend: request / response structs in `model/`, logic in `processor/`, handlers in `internal/api_<area>.go` wrapped with `withLogging`, registered in `addServices` (`internal/backend.go`).
4. Frontend: call it through `api` from `apiClient.ts`, show errors with `extractErrorMessage`.

## Tests and checks

Before a change is done, all of these pass:

```bash
cd web/backend && go build ./... && go vet ./... && go test ./...
make lint
cd web/frontend && pnpm build && pnpm lint
```

The backend tests run tmux for real, each on a throwaway socket with temporary folders and a fake `claude` script: they never touch `~/office`, `~/.claude` or the `claufice` socket.

CI (`.github/workflows/`) runs the Go build and tests, golangci-lint, the frontend build, and checks that commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:`, ...).

## Frontend dependencies

| Task | Command (in `web/frontend`) |
| - | - |
| Install exactly what is locked | `pnpm install --frozen-lockfile` (what `make` and CI run) |
| Add / upgrade a dependency | `pnpm add <name>@<version>` (`-D` for build tools), then commit `package.json` and `pnpm-lock.yaml` together |
| Why is a package here | `pnpm why <name>` |

Settings in `web/frontend/pnpm-workspace.yaml` make a poisoned package harder to pull in:

- **Locked.** Installs use `--frozen-lockfile`: exactly the versions and checksums in `pnpm-lock.yaml`.
- **No new releases for a day.** `minimumReleaseAge: 1440`: a version published less than 24 hours ago is not installed.
- **No dependency scripts.** Install scripts (`postinstall`, ...) run only for packages set to `true` under `allowBuilds`.
- **No exotic sub-dependencies.** `blockExoticSubdeps: true`: no git or tarball URL dependencies.
- **Strict layout.** Code can only import what `package.json` declares.

The web UI only loads files from its own origin (the CSP): fonts and images are bundled (`@fontsource-variable/jetbrains-mono`, `src/assets/`).
