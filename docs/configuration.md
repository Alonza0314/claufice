# Configuration

claufice reads one YAML file, given with `-c`:

```bash
./build/claufice -c config.yaml
```

The repository has two: [config.yaml](../config.yaml) for running on the host and [docker/config.yaml](../docker/config.yaml) for the container. A field added to one goes in the other too (and in `web/backend/config/config.go`).

## backend

| Field | Default in config.yaml | |
| - | - | - |
| `username` / `password` | `admin` / `0000` | The single sign-in. **Change both.** |
| `port` | `8889` | The port to listen on, on every network interface. |
| `jwt.secret` | `claufice` | Signs the session tokens. **Use a long random string** (at least 16 characters); changing it signs everyone out. |
| `jwt.expiresIn` | `15m` | Lifetime of the access token (the session cookie). The page renews it on its own. |
| `jwt.refreshExpiresIn` | `720h` | How long a sign-in lasts without signing in again. |
| `db.type` | `bbolt` | The only database type. |
| `db.path` | `/tmp/claufice.db` | The database: employees, former employees, statuses. **`/tmp` is wiped on reboot**: for real use set a lasting absolute path, e.g. `/home/<you>/.local/share/claufice/claufice.db` (`~` is not expanded here). |
| `frontendFilePath` | `build/frontend` | The built web frontend. Relative paths are relative to the working directory. |
| `trustedProxies` | `[]` | Reverse proxies (IPs or CIDRs) whose `X-Forwarded-For` / `X-Forwarded-Proto` are believed. Leave empty unless claufice is behind a proxy. |
| `rateLimit.loginPerIP` / `loginIPWindow` | `20` / `1m` | Sign-in attempts per client IP per window. |
| `rateLimit.loginFailuresPerUsername` / `loginFailureWindow` | `5` / `15m` | Failed sign-ins per username per window; a success resets it. |

## office

Every field is optional; a missing one takes the default.

| Field | Default | |
| - | - | - |
| `root` | `~/office` | One folder per employee; dismissed employees go to `<root>/.former`. |
| `dataDir` | `~/.local/share/claufice` | claufice's own files: the claude hooks settings and the hook token. |
| `claudePath` | `claude` | The claude CLI, looked up in `PATH`. |
| `tmuxPath` | `tmux` | The tmux binary, looked up in `PATH`. |
| `tmuxSocket` | `claufice` | The tmux socket name (`tmux -L claufice`), kept apart from your own tmux. |
| `maxActive` | `0` | How many employees may be at work (have a running session) at once; `0` is no limit. Hiring, starting and rehiring past it answer 409; restart is not limited; at boot the oldest on-duty employees resume up to it and the rest go off duty. |

`~` at the start of `root` and `dataDir` is your home directory.

To look at the employees' sessions from a shell: `tmux -L claufice ls`, `tmux -L claufice attach -t <folder>` (detach with `Ctrl-b d`, never `exit`).

## logger

| Field | Default | |
| - | - | - |
| `level` | `info` | `debug`, `info`, `warn` or `error`. |
