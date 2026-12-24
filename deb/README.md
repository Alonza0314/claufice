# The claufice .deb

English | [繁體中文](./README-zh.md)

How the Debian package is built, what it installs, and where claufice keeps its config, database and other files once it runs.

## This folder

```
deb/
├── release.sh                      builds the package: ./deb/release.sh v1.2.3
└── claufice/                       template of the package root
    ├── DEBIAN/
    │   ├── control                 package metadata (<version> and <arch> filled in by release.sh)
    │   ├── postinst                after install / upgrade
    │   └── prerm                   before removal / upgrade
    └── usr/lib/systemd/user/
        ├── claufice-tmux.service   the tmux server holding the employees' sessions
        └── claufice.service        the web backend
```

## Building

| How | Command | Output |
| - | - | - |
| On a release | Publish a GitHub release tagged `vX.Y.Z`: `.github/workflows/release_deb.yaml` runs `release.sh` and attaches the package to the release | `claufice_X.Y.Z_amd64.deb` |
| Locally | `make deb VERSION=vX.Y.Z` (needs `dpkg-deb`) | `pkg/claufice_X.Y.Z_<arch>.deb` |

`release.sh` runs `make`, then puts together the package root under `pkg/`:

1. the binary, the built frontend and the two user services;
2. the config template: the repo's `config.yaml` with three changes, checked after the edit:
   - `frontendFilePath: "/usr/share/claufice/frontend"`
   - `db.path: "~/.local/share/claufice/claufice.db"` (instead of `make run`'s `~/office_dev/claufice.db`)
   - `port: 9999` (`make run` keeps 8889, so a build from source can run next to the installed office)
3. `DEBIAN/`, with the version, the architecture and `Installed-Size`;
4. `dpkg-deb --root-owner-group --build`: every file is owned by root, directories 0755, files 0644 (the binary 0755).

Dependencies: `tmux (>= 3.2)`, `curl` (the claude hooks report through it), `systemd`. The claude CLI is not a dependency: it is installed per user, outside apt.

## What the package installs

| Path | What |
| - | - |
| `/usr/bin/claufice` | The backend |
| `/usr/share/claufice/frontend/` | The web pages |
| `/usr/share/claufice/config.yaml` | The config template. Never read by the running office: each user gets a copy (below) |
| `/usr/lib/systemd/user/claufice-tmux.service` | `tmux -L claufice -D`: the employees' sessions, apart from the backend so that restarting or upgrading it never ends them |
| `/usr/lib/systemd/user/claufice.service` | `claufice -c ~/.config/claufice/config.yaml`; requires and starts after the tmux service |
| `/usr/share/doc/claufice/copyright` | The license |

Both services are systemd **user** services: they run as the user whose claude sign-in the office uses, with a `PATH` that adds `~/.local/bin` (where claude usually lives).

## Where your files are

Everything claufice writes while it runs is in the home directory of the user running it. None of it belongs to the package: upgrades leave it alone, and `apt remove` / `apt purge` do not delete it.

| What | Where | Created |
| - | - | - |
| **Config** | `~/.config/claufice/config.yaml` (0600: it holds the sign-in and the JWT secret) | On the first start of `claufice.service`, copied from `/usr/share/claufice/config.yaml` if it does not exist |
| **Database** (employees, former employees, statuses, sessions) | `~/.local/share/claufice/claufice.db` (`db.path`) | On the first start |
| Hooks settings and hook token | `~/.local/share/claufice/` (`office.dataDir`): `hooks-settings.json`, `hook-token` | On the first start |
| Employees' folders | `~/office/<folder>` (`office.root`) | When you hire |
| Dismissed employees | `~/office/.former/` | When you dismiss |
| Conversations | `~/.claude/projects/<folder path>/<session id>.jsonl` | By claude itself |
| Logs | The user journal: `journalctl --user -u claufice.service` | — |

- **To change the config**, edit `~/.config/claufice/config.yaml`, then `systemctl --user restart claufice.service`. Editing `/usr/share/claufice/config.yaml` does nothing for a user who already has a config.
- Keep `office.tmuxSocket` at `claufice`: it is the socket of `claufice-tmux.service`.
- To start over with a fresh config, delete `~/.config/claufice/config.yaml` and restart `claufice.service`.

## Install, upgrade, removal

`install.sh` and `uninstall.sh` at the repository root do all of this for you (download with curl, no clone needed); the table is what the package itself does.


| Step | What the package does |
| - | - |
| Install | Copies the files and enables nothing: the user running claude runs `systemctl --user enable --now claufice-tmux.service claufice.service`, and `sudo loginctl enable-linger "$USER"` to keep it running after logout and at boot. `postinst` prints these steps on a first install, unless `install.sh` runs it (`CLAUFICE_INSTALLER`): the script does them itself |
| Upgrade | `postinst` reloads systemd for every user with a running user manager and restarts their `claufice.service` if it is active. `claufice-tmux.service` is not restarted, so the employees keep working |
| Removal | `prerm` stops and disables both services for every user running them, which ends the employees' sessions. Every file in "Where your files are" stays |

To remove everything, after `sudo apt remove claufice`, as that user:

```bash
rm -rf ~/.config/claufice ~/.local/share/claufice   # config, database, hook token
# ~/office (the employees' folders) and ~/.claude/projects (the conversations) only if you want them gone too
```
