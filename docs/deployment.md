# Deployment

English | [繁體中文](../docs-zh/deployment.md)

claufice is meant to run on the machine where you use claude, as your own user: the employees are real claude sessions with your sign-in and your files.

Install it from the `.deb` of a release (see [Install from deb](../README.md#install-from-deb)), or build and run it by hand. An install script that also sets up the prerequisites is on the way.

## Before the first run

- tmux 3.2 or later: `tmux -V`
- the claude CLI, set up and signed in: `claude auth status`
- `config.yaml` edited: the sign-in, `jwt.secret` and a lasting `db.path` (see [Configuration](./configuration.md))

## Running by hand

```bash
make
make run          # ./build/claufice -c config.yaml
```

The employees' sessions run in their own tmux server (`tmux -L claufice-dev` with the repository's `config.yaml`): stopping or restarting claufice does not end them, and claufice starts every employee who was on duty when it starts again.

## Running as a service

To survive logouts and reboots, the office runs as two systemd **user** services, kept apart so that restarting the backend never takes the sessions with it:

| Service | Runs |
| - | - |
| tmux server | `tmux -L <office.tmuxSocket> -D`: holds every employee's session; `-D` keeps it in the foreground and alive with no sessions |
| claufice | `claufice -c <config>`, started after the tmux server |

Both need a `PATH` that finds claude (systemd's usually lacks `~/.local/bin`), and `loginctl enable-linger $USER` lets them run without a login and start at boot.

## The `.deb` package

| Path | What |
| - | - |
| `/usr/bin/claufice` | The backend |
| `/usr/share/claufice/frontend/` | The web pages |
| `/usr/share/claufice/config.yaml` | The config template: the frontend under `/usr/share`, the database at `~/.local/share/claufice/claufice.db` |
| `/usr/lib/systemd/user/claufice-tmux.service` | The tmux server (`tmux -L claufice -D`) |
| `/usr/lib/systemd/user/claufice.service` | The backend, after and requiring the tmux service; its `PATH` adds `~/.local/bin` |

- **Your config** is `~/.config/claufice/config.yaml`, copied from the template (mode 0600) on the first start of `claufice.service`; the package never touches it again. Keep `office.tmuxSocket` at `claufice`, the socket of `claufice-tmux.service`.
- **Installing** enables nothing: as the user who runs claude, `systemctl --user enable --now claufice-tmux.service claufice.service`, and `sudo loginctl enable-linger "$USER"`.
- **Upgrading** restarts `claufice.service` for every user running it; `claufice-tmux.service` and the employees' sessions are left alone.
- **Removing** stops and disables both services for every user running them, which ends the employees' sessions. Their folders, the conversations in `~/.claude`, `~/.config/claufice` and `~/.local/share/claufice` stay.
- Logs: `journalctl --user -u claufice.service`.

### Building a release

Publishing a GitHub release tagged `vX.Y.Z` runs `.github/workflows/release_deb.yaml`: it builds `claufice_X.Y.Z_amd64.deb` with `deb/release.sh` and attaches it to the release. To build one locally: `make deb VERSION=vX.Y.Z` (needs `dpkg-deb`), which writes `pkg/claufice_X.Y.Z_<arch>.deb`.

## Reaching the office from another machine

claufice listens on every network interface and speaks plain HTTP. Rather than exposing the port:

- **SSH tunnel**: `ssh -L 9999:localhost:9999 <host>`, then open `http://localhost:9999` on your machine (the installed office's port; `8889` for `make run`) (desktop notifications work, since it is `localhost`).
- **Tailscale** or another private network, with the port closed to everything else.
- A **reverse proxy** with HTTPS in front of it: list the proxy in `backend.trustedProxies` so the sign-in rate limits see real client IPs and cookies are marked `Secure`. The proxy must pass WebSocket upgrades on `/api/employees/*/terminal`.

Block the port in the firewall for everything else. See [Security](./security.md).
