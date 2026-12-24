# scripts

English | [繁體中文](./README-zh.md)

One script per tool claufice needs. `install.sh` at the repository root uses `install_curl.sh`, `install_tmux.sh` and `install_claude.sh` (run with curl, it downloads them from GitHub at the release's version); the others are for building from source. Debian and Ubuntu only (the platforms of the `.deb`).

## The tools

| Script | Tool | Needed for | Installs |
| - | - | - | - |
| `install_curl.sh` | curl | Running (the claude hooks), the other scripts' downloads | apt |
| `install_tmux.sh` | tmux 3.2+ | Running: holds the employees' sessions | apt |
| `install_claude.sh` | claude CLI | Running: the employees. **As the user who runs claufice, not root** | Anthropic's native installer, `~/.local/bin` |
| `install_git.sh` | git | Building from source | apt |
| `install_make.sh` | make | Building from source | apt |
| `install_go.sh` | Go | Building the backend | go.dev tarball, `/usr/local/go` (+ `/etc/profile.d/go.sh`) |
| `install_node.sh` | Node.js | Building the frontend | nodejs.org tarball, `/usr/local/lib/nodejs`, linked in `/usr/local/bin` |
| `install_pnpm.sh` | pnpm | Building the frontend (needs Node.js) | corepack, shim in `/usr/local/bin` |
| `install_golangci_lint.sh` | golangci-lint | `make lint` | golangci-lint's installer, `/usr/local/bin` |

Downloads are checked against the publisher's SHA-256 (Go, Node.js; golangci-lint's installer checks its own). `install_claude.sh` only installs claude: signing in is left to the user (`claude`), the scripts never touch the claude sign-in.

## Usage

Every `install_<tool>.sh` takes the same options:

| Option | What |
| - | - |
| `-c`, `--check` | Only check: exit 0 if the tool is installed (and new enough), 1 if not. Installs nothing |
| `-f`, `--force` | Install even if it is already installed |
| `-v`, `--version <v>` | The version to install, for the tools that are not from apt (go, node, pnpm, golangci-lint, claude) |
| `-h`, `--help` | The usage |

Without `--force`, a script does nothing when the tool is already installed at the required version or later, so running it again is safe. Steps that change the system run with `sudo` (or directly as root).

```bash
./scripts/install_tmux.sh            # install if missing
./scripts/install_go.sh -c           # is Go 1.26.2+ installed?
./scripts/install_node.sh -v 24      # the latest Node.js 24
```

## The format

Every script follows the same layout, so a new one is a copy of an existing one (`install_make.sh` for an apt package, `install_go.sh` for a download):

1. `#!/bin/bash`, then the header block: what it installs and why, `usage:`, `e.g.`.
2. **The version**, right under the header: `VERSION="..."` (or `REQUIRED="..."`, the oldest version that works, for tmux). Change it there. Keep these in step with the project:

   | Script | Keep in step with |
   | - | - |
   | `install_go.sh` | the `go` line of `web/backend/go.mod` |
   | `install_node.sh` | `node-version` in `.github/workflows/react.yaml` |
   | `install_pnpm.sh` | `packageManager` in `web/frontend/package.json` |
   | `install_golangci_lint.sh` | `version` in `.github/workflows/golangci-lint.yaml` |

3. `set -euo pipefail`, `usage()`, then `source common.sh`.
4. The options, parsed in a `while` / `case` loop (`-x|--long`); anything else prints the usage and exits 1.
5. `tool_version` (prints the installed version, nothing if missing) and `tool_install`.
6. `install_main "<name>"` from `common.sh`: the check / skip / install / verify flow.

`common.sh` holds the shared helpers: messages (`info` `[+]`, `ok` `[✔]`, `warn` `[!]`, `error` / `die` `Error:`), `version_ge`, `SUDO`, `apt_install`, `arch_name`, `make_tmp`, `download`, `verify_sha256` and `install_main`.
