# Deployment

claufice is meant to run on the machine where you use claude, as your own user: the employees are real claude sessions with your sign-in and your files.

A setup script that installs claufice and its services is on the way. Until then, build and run it by hand.

## Before the first run

- tmux 3.2 or later: `tmux -V`
- the claude CLI, set up and signed in: `claude auth status`
- `config.yaml` edited: the sign-in, `jwt.secret` and a lasting `db.path` (see [Configuration](./configuration.md))

## Running by hand

```bash
make
make run          # ./build/claufice -c config.yaml
```

The employees' sessions run in their own tmux server (`tmux -L claufice`): stopping or restarting claufice does not end them, and claufice starts every employee who was on duty when it starts again.

## Running as a service

To survive logouts and reboots, the office runs as two systemd **user** services, kept apart so that restarting the backend never takes the sessions with it:

| Service | Runs |
| - | - |
| tmux server | `tmux -L <office.tmuxSocket> -D`: holds every employee's session; `-D` keeps it in the foreground and alive with no sessions |
| claufice | `claufice -c <config>`, started after the tmux server |

Both need a `PATH` that finds claude (systemd's usually lacks `~/.local/bin`), and `loginctl enable-linger $USER` lets them run without a login and start at boot. The setup script will set this up.

## Reaching the office from another machine

claufice listens on every network interface and speaks plain HTTP. Rather than exposing the port:

- **SSH tunnel**: `ssh -L 8889:localhost:8889 <host>`, then open `http://localhost:8889` on your machine (desktop notifications work, since it is `localhost`).
- **Tailscale** or another private network, with the port closed to everything else.
- A **reverse proxy** with HTTPS in front of it: list the proxy in `backend.trustedProxies` so the sign-in rate limits see real client IPs and cookies are marked `Secure`. The proxy must pass WebSocket upgrades on `/api/employees/*/terminal`.

Block the port in the firewall for everything else. See [Security](./security.md).

## Docker

A Dockerfile and a compose file are kept in [docker/](../docker/README.md), but a container cannot run the claude CLI and tmux of the host, where your sign-in and files are: run claufice on the host for real use.
