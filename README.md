# claufice

English | [繁體中文](./README-zh.md)

![Claude Office: every session, a teammate.](./assets/claufice.png)

**Claude Office** is a web office for the [Claude Code](https://docs.claude.com/en/docs/claude-code) CLI. Each employee is a folder under `~/office` with its own `claude` session running in tmux on your machine. Open the office in a browser to hire teammates, see at a glance who is working and who needs you, and step into anyone's seat to work with them in a live terminal — without opening a terminal yourself.

- **Real sessions, nothing emulated.** Every employee is the `claude` CLI you already use, in its own folder, with its own conversation. No API keys, no Agent SDK: it runs the CLI on the host.
- **Know who needs you.** Hooks report what each employee is doing. When one asks for permission, asks a question or fails, you get an in-page notice, a desktop notification, a count in the tab title and a bell in the top bar.
- **Sessions that keep running.** Sessions live in tmux, apart from the web server: closing the page or restarting the backend never interrupts an employee, and employees on duty come back after a reboot.
- **In your language.** The interface speaks Traditional Chinese and English, following your browser unless you pick one.
- **Manage the team.** Hire, go off duty, restart, interrupt, edit an employee's title and standing instructions (their `CLAUDE.md`), dismiss and rehire — nothing is deleted until you say so.
- **Hand over files.** Upload files or whole folders to an employee's `upload/` folder, browse them, download, rename, delete and edit text files right on the page.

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

## Install from deb

On Debian or Ubuntu (amd64), as the user who will run claufice (not root):

```bash
curl -fsSL https://raw.githubusercontent.com/Alonza0314/claufice/main/install.sh | bash
```

It installs what claufice needs (curl, tmux, the claude CLI), the `.deb` of the latest release, your config at `~/.config/claufice/config.yaml` (it asks for the sign-in: Enter keeps `admin` / `0000`), and starts the office as systemd user services that keep running after logout and at boot. Signing in to claude is up to you: the script offers it, or run `claude` afterwards. Options go after `bash -s --`, e.g. `-v v1.0.0` for a given release, `-y` to ask nothing.

To remove it (the employees' folders and conversations stay; `-p` also deletes your config and database):

```bash
curl -fsSL https://raw.githubusercontent.com/Alonza0314/claufice/main/uninstall.sh | bash
```

To build from source instead, see [Development](./docs/en/development.md#build-and-run-from-source).

Then open `http://<host>:9999` (`8889` for a build from source), sign in, and hire your first teammate: give a name, a folder name and how much they may do without asking. The first time, claude asks whether to trust the new folder — answer it in the seat's terminal. Then tell your teammate what their job is.

> **Anyone who can sign in to the office can run commands on this machine** through the employees. claufice listens on every network interface: change the default credentials, and keep the port behind a firewall, an SSH tunnel or Tailscale. See [Security](./docs/en/security.md).

## Documentation

| Document | What's in it |
| - | - |
| [Using the office](./docs/en/usage.md) | Hiring, the seat, statuses and notifications, managing and dismissing employees |
| [Configuration](./docs/en/configuration.md) | Every field of `config.yaml` |
| [Deployment](./docs/en/deployment.md) | Running it, the `.deb` package and its services, building a release, remote access |
| [Security](./docs/en/security.md) | What the office can do on your machine, and how sign-in is protected |
| [Development](./docs/en/development.md) | Building, the project layout, adding an API, tests and dependencies |

## License

[Apache License 2.0](./LICENSE)
