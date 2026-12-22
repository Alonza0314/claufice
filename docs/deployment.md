# Deployment

claufice is meant to run on the machine where you use claude, as your own user: the employees are real claude sessions with your sign-in and your files.

## Check the machine: `claufice doctor`

```bash
make doctor                                # or: ./build/claufice doctor -c config.yaml
```

One line per check, `[ OK ]`, `[WARN]` or `[FAIL]`; it exits 1 if anything fails:

- the config loads; `office.root` and `office.dataDir` can be created and written; the built frontend is there
- tmux is found and is 3.2 or later
- claude is found, its version, and it is signed in (`claude auth status`: only `loggedIn` and `authMethod` are read, no credential is printed)
- `backend.port` is free (`[WARN]` if taken: claufice may already be running)
- the systemd user manager answers, and linger is on
- security: the default `admin` / `0000`, a default or short `jwt.secret`, and a reminder that claufice listens on every interface

```text
[ OK ] tmux 3.6 (/usr/bin/tmux)
[ OK ] claude 已登入 (authMethod: claude.ai)
[WARN] linger 沒有開啟：... 執行 loginctl enable-linger alice
```

## Run it as a systemd user service

Two **user** services keep the office running after you log out and start it at boot:

| Unit | Runs |
| - | - |
| `claufice-tmux.service` | `tmux -L <office.tmuxSocket> -D`: the tmux server that holds every employee's session |
| `claufice.service` | `claufice -c <config>` in the directory you installed from; wants and starts after the tmux service |

Because the sessions live in their own service, restarting or upgrading the backend never ends them. Both units get `Environment=PATH=<your PATH at install time>` (systemd's `PATH` usually lacks `~/.local/bin`, where claude lives) and `Restart=on-failure`.

Install from your own terminal (not from a tool with a different `PATH`), in the repository directory:

```bash
make                                                        # the unit points at ./build/claufice
./build/claufice doctor -c config.yaml                      # fix every [FAIL]
./build/claufice service install -c config.yaml --dry-run   # only print the unit files
./build/claufice service install -c config.yaml --enable    # write, daemon-reload, enable --now
loginctl enable-linger $USER                                # run without a login, start at boot
```

- The unit files go to `$XDG_CONFIG_HOME/systemd/user` (default `~/.config/systemd/user`). The directory you install from becomes the backend's working directory (`frontendFilePath` is relative). `make install-service` installs without `--enable`.
- If the `claufice` tmux server is already running (for example from `make run`), `--enable` enables nothing: stop the running backend, send the employees off duty or run `tmux -L claufice kill-server`, then `systemctl --user enable --now claufice-tmux.service claufice.service`.
- Set `db.path` to a lasting path first (see [Configuration](./configuration.md)): with the database in `/tmp`, a reboot forgets every employee and there is nobody to bring back.

Day to day:

| Task | Command |
| - | - |
| Logs | `journalctl --user -u claufice -f` |
| Restart the backend only (sessions stay) | `systemctl --user restart claufice` |
| Upgrade | `git pull && make && systemctl --user restart claufice` |
| Status | `systemctl --user status claufice claufice-tmux` |

`./build/claufice service uninstall` stops and disables both services — **this ends every employee's session** (their folders and conversations stay) — removes the unit files and reloads systemd.

## Reaching the office from another machine

claufice listens on every network interface and speaks plain HTTP. Rather than exposing the port:

- **SSH tunnel**: `ssh -L 8889:localhost:8889 <host>`, then open `http://localhost:8889` on your machine (desktop notifications work, since it is `localhost`).
- **Tailscale** or another private network, with the port closed to everything else.
- A **reverse proxy** with HTTPS in front of it: list the proxy in `backend.trustedProxies` so the sign-in rate limits see real client IPs and cookies are marked `Secure`. The proxy must pass WebSocket upgrades on `/api/employees/*/terminal`.

Block the port in the firewall for everything else. See [Security](./security.md).

## Docker

A Dockerfile and a compose file are kept in [docker/](../docker/README.md), but a container cannot run the claude CLI and tmux of the host, where your sign-in and files are: use the systemd services above for real use.
