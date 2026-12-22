# claufice

![claufice](./assets/claufice.png)

Claude Office: a web office running on one host. Each employee is a folder under `~/office`, backed by a real `claude` CLI session in tmux, so you can watch their status and talk to them from the browser without opening a terminal.

Go (gin) backend + React (Vite, TypeScript) frontend.

## Develop Environment

| DevOpts | Version |
| - | - |
| OS | Ubuntu 25.04 |
| go | 1.26.2 |
| nodejs | v22.23.3 |
| pnpm | 12.30.1 (through corepack, pinned by `packageManager` in `web/frontend/package.json`) |

## Make

| Type | Command |
| - | - |
| Make all | `make` |
| Backend | `make backend` |
| Frontend | `make frontend` |
| Run | `make run` |
| Check the host | `make doctor` |
| Install systemd user services | `make install-service` |
| Tidy | `make tidy` |
| Lint | `make lint` |
| Generate frontend openapi | `make openapi` |
| Docker image | `make docker` |
| Clean (build + db) | `make clean` |

`make` builds the backend binary and the frontend resources under the `build` directory.

## Execute

Setup the configuration file: [config.yaml](./config.yaml)

And run:

```bash
make run
```

## Doctor

`claufice doctor -c config.yaml` (or `make doctor`) checks that the host is ready, one line per check, and exits 1 if any check is `[FAIL]`:

- the config loads; `office.root` and `office.dataDir` can be created and written; the built frontend is there
- tmux is found (`office.tmuxPath`) and is at least 3.2
- claude is found (`office.claudePath`), its version, and it is logged in (`claude auth status`; only `loggedIn` / `authMethod` are read, no credential is printed)
- `backend.port` can be bound (`[WARN]` if in use: claufice may already be running)
- the systemd user manager answers, and linger is on (`loginctl enable-linger $USER`)
- security: default `admin` / `0000`, a default or short (< 16) `jwt.secret`, and a reminder that the backend listens on every interface

```text
[ OK ] tmux 3.6 (/usr/bin/tmux)
[ OK ] claude 已登入 (authMethod: claude.ai)
[WARN] linger 沒有開啟：... 執行 loginctl enable-linger alice
[FAIL] ...
```

## Deploy (systemd)

Run claufice as two systemd **user** services, so it starts at boot and the employees' sessions survive a backend restart:

| Unit | Runs |
| - | - |
| `claufice-tmux.service` | `tmux -L <office.tmuxSocket> -D`: the tmux server holding every employee's claude session |
| `claufice.service` | `claufice -c <config>` in the install directory, `Wants=` / `After=` the tmux service |

Both get `Environment=PATH=<your PATH at install time>` (systemd's PATH usually lacks `~/.local/bin`, where claude lives) and `Restart=on-failure`.

```bash
make                                                    # build first: the unit points at ./build/claufice
./build/claufice doctor -c config.yaml                  # fix every [FAIL]
./build/claufice service install -c config.yaml --dry-run   # only print the unit files
./build/claufice service install -c config.yaml --enable    # write, daemon-reload, enable --now
loginctl enable-linger $USER                            # keep running after logout, start at boot
```

- The unit files go to `$XDG_CONFIG_HOME/systemd/user` (default `~/.config/systemd/user`); install from the repo directory, it becomes the backend's `WorkingDirectory` (`frontendFilePath` is relative). `make install-service` installs without `--enable`.
- If the `claufice` tmux server is already running (e.g. from `make run`), `--enable` does not enable anything: send the employees off duty or `tmux -L claufice kill-server`, stop the running backend, then `systemctl --user enable --now claufice-tmux.service claufice.service`.
- Logs: `journalctl --user -u claufice -f`. Restart the backend only: `systemctl --user restart claufice` (the sessions stay).
- `claufice service uninstall` stops and disables both services (**this ends every employee's session**; their folders stay), removes the unit files and reloads systemd.

## Security

- **Sessions in cookies.** Signing in sets an HttpOnly access-token cookie (15 minutes by default, `jwt.expiresIn`), an HttpOnly refresh-token cookie sent only to `/api/auth/refresh` (`jwt.refreshExpiresIn`, 30 days) and a readable CSRF cookie, all `SameSite=Strict` and `Secure` over HTTPS. No token is ever in a response body or in `localStorage`, so an injected script can't steal one. On a 401 the page renews the session once, then goes back to `/login`. Logout deletes the cookies; the tokens are not stored server-side, so a copied one stays valid until it expires.
- **CSRF.** Every state-changing `/api` request sends `X-CSRF-Token`: the CSRF cookie's value, bound to the account (any value before sign-in).
- **No CORS.** The backend sends no `Access-Control-Allow-*` headers, so only pages from its own origin can call the API.
- **Security headers** on every response: a strict `Content-Security-Policy` (everything from the site itself), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and HSTS over HTTPS only.
- **Sign-in rate limits** (`rateLimit` in the config): every attempt per client IP and failed attempts per username, answering 429 with `Retry-After`.
- **Behind a reverse proxy**, list it in `trustedProxies` (IPs or CIDRs): only then are `X-Forwarded-For` (the client IP for the rate limits) and `X-Forwarded-Proto` (HSTS, `Secure` cookies) believed.

## Develop Steps

`web/openapi.yaml` is the single source of truth for the API.

1. Add or change the paths and schemas in `web/openapi.yaml`.
2. Run `make openapi` to regenerate the typescript client in `web/frontend/src/api` (never edit it by hand).
3. Implement the routes in the backend (`web/backend/internal/api_xxx.go` + `processor`).
4. Call them from the frontend through `api` in `web/frontend/src/apiClient.ts`.
5. Go to make!

For frontend development with hot reload, run the backend (`make backend && make run`) and then `pnpm dev` in `web/frontend`: Vite proxies `/api` to `http://localhost:8888`, or to `VITE_DEV_API_TARGET` if set.

## Frontend dependencies

The frontend uses pnpm through corepack, at the version pinned by `packageManager` in `web/frontend/package.json` (corepack checks its checksum). Once per machine: `corepack enable pnpm`.

| Task | Command (in `web/frontend`) |
| - | - |
| Install exactly what is locked | `pnpm install --frozen-lockfile` (what `make`, the Dockerfile and CI run) |
| Add / upgrade a dependency | `pnpm add <name>@<version>` (`-D` for build tools), then commit `package.json` and `pnpm-lock.yaml` together |
| Why is a package here | `pnpm why <name>` |

Settings in `web/frontend/pnpm-workspace.yaml` make a poisoned package harder to pull in:

- **Locked.** Installs use `--frozen-lockfile`: exactly the versions and checksums in `pnpm-lock.yaml`.
- **No new releases for a day.** `minimumReleaseAge: 1440`: a version published less than 24 hours ago is not installed. Set explicitly, so it is strict.
- **No dependency scripts.** Install scripts (`postinstall`, ...) run only for packages set to `true` under `allowBuilds`; each one is decided there (esbuild's is off: it does not need it).
- **No exotic sub-dependencies.** `blockExoticSubdeps: true`: no git or tarball URL dependencies.
- **Strict layout.** Code can only import what `package.json` declares.

`.dockerignore` keeps local `node_modules` and builds out of the image build.

See [CLAUDE.md](./CLAUDE.md) for the project conventions.
