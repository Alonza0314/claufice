# claufice

![Claude Office: every session, a teammate.](./assets/claufice.png)

**Claude Office** is a web office for the [Claude Code](https://docs.claude.com/en/docs/claude-code) CLI. Each employee is a folder under `~/office` with its own `claude` session running in tmux on your machine. Open the office in a browser to hire teammates, see at a glance who is working and who needs you, and step into anyone's seat to work with them in a live terminal — without opening a terminal yourself.

- **Real sessions, nothing emulated.** Every employee is the `claude` CLI you already use, in its own folder, with its own conversation. No API keys, no Agent SDK: it runs the CLI on the host.
- **Know who needs you.** Hooks report what each employee is doing. When one asks for permission, asks a question or fails, you get an in-page notice, a desktop notification, a count in the tab title and a bell in the top bar.
- **Sessions that keep running.** Sessions live in tmux, apart from the web server: closing the page or restarting the backend never interrupts an employee, and employees on duty come back after a reboot.
- **In your language.** The interface speaks Traditional Chinese and English, following your browser unless you pick one.
- **Manage the team.** Hire, go off duty, restart, interrupt, edit an employee's title and standing instructions (their `CLAUDE.md`), dismiss and rehire — nothing is deleted until you say so.

## How it works

```text
browser (React, xterm.js)
   │  REST: the team        WebSocket: one live terminal per seat
claufice (Go)
   │  a PTY per open terminal: tmux attach
tmux server (socket "claufice")
   │  one session per employee: claude, in ~/office/<folder>
   └─ claude hooks ──► claufice: what each employee is doing
```

## Requirements

- Linux
- [tmux](https://github.com/tmux/tmux) 3.2 or later
- The [claude CLI](https://docs.claude.com/en/docs/claude-code), set up and signed in on this machine

## Install

Each release on GitHub has a `.deb` for Debian and Ubuntu (amd64). Download it and install it with apt, which also installs tmux and curl:

```bash
VERSION=1.0.0   # the release you want: https://github.com/Alonza0314/claufice/releases
curl -fLO "https://github.com/Alonza0314/claufice/releases/download/v${VERSION}/claufice_${VERSION}_amd64.deb"
sudo apt install "./claufice_${VERSION}_amd64.deb"
```

claufice runs as **your own user**, with your claude sign-in, so the package enables nothing by itself. As that user (not root):

```bash
claude auth status                                                      # claude set up and signed in
systemctl --user enable --now claufice-tmux.service claufice.service   # start the office
sudo loginctl enable-linger "$USER"                                     # keep it running after logout and at boot
```

The first start writes your config to `~/.config/claufice/config.yaml`. Change the sign-in and `jwt.secret` there, then `systemctl --user restart claufice.service`:

```yaml
backend:
  username: "admin"            # change
  password: "0000"             # change
  port: 8889
  jwt:
    secret: "claufice"         # change to a long random string
```

Upgrade by installing a newer `.deb` the same way: the backend restarts, and the employees keep working. `sudo apt remove claufice` stops the office; the employees' folders, their conversations and your config stay.

An install script that also sets up the prerequisites is on the way. To build from source instead, see [Development](./docs/development.md#build-and-run-from-source).

## First steps

Open `http://localhost:8889`, sign in, and hire your first teammate: give a name, a folder name and how much they may do without asking. The first time, claude asks whether to trust the new folder — answer it in the seat's terminal. Then tell your teammate what their job is.

> **Anyone who can sign in to the office can run commands on this machine** through the employees. claufice listens on every network interface: change the default credentials, and keep the port behind a firewall, an SSH tunnel or Tailscale. See [Security](./docs/security.md).

## Documentation

| Document | What's in it |
| - | - |
| [Using the office](./docs/usage.md) | Hiring, the seat, statuses and notifications, managing and dismissing employees |
| [Configuration](./docs/configuration.md) | Every field of `config.yaml` |
| [Deployment](./docs/deployment.md) | Running it, the `.deb` package and its services, building a release, remote access |
| [Security](./docs/security.md) | What the office can do on your machine, and how sign-in is protected |
| [Development](./docs/development.md) | Building, the project layout, adding an API, tests and dependencies |

## License

[Apache License 2.0](./LICENSE)
