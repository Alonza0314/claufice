# scripts

[English](./README.md) | 繁體中文

claufice 需要的每個工具各有一個安裝腳本。根目錄的 `install.sh` 會用到其中的 `install_curl.sh`、`install_tmux.sh` 和 `install_claude.sh`（用 curl 執行時，會從 GitHub 下載對應版本的這幾個腳本）；其他的是從原始碼建置時用的。只支援 Debian 和 Ubuntu（也就是 `.deb` 支援的平台）。

## 工具

| 腳本 | 工具 | 用途 | 安裝方式 |
| - | - | - | - |
| `install_curl.sh` | curl | 執行時（claude hook 回報狀態），以及其他腳本的下載 | apt |
| `install_tmux.sh` | tmux 3.2 以上 | 執行時：保持員工的 session | apt |
| `install_claude.sh` | claude CLI | 執行時：員工本身。**要用執行 claufice 的使用者身分執行，不能用 root** | Anthropic 官方安裝程式，裝到 `~/.local/bin` |
| `install_git.sh` | git | 從原始碼建置 | apt |
| `install_make.sh` | make | 從原始碼建置 | apt |
| `install_go.sh` | Go | 建置後端 | go.dev 官方壓縮檔，裝到 `/usr/local/go`（並寫入 `/etc/profile.d/go.sh`） |
| `install_node.sh` | Node.js | 建置前端 | nodejs.org 官方壓縮檔，裝到 `/usr/local/lib/nodejs`，並連結到 `/usr/local/bin` |
| `install_pnpm.sh` | pnpm | 建置前端（需要先有 Node.js） | corepack，shim 放在 `/usr/local/bin` |
| `install_golangci_lint.sh` | golangci-lint | `make lint` | golangci-lint 官方安裝程式，裝到 `/usr/local/bin` |

下載的檔案會用發布者提供的 SHA-256 驗證（Go、Node.js；golangci-lint 的安裝程式會自己驗證）。`install_claude.sh` 只負責安裝 claude，登入交給使用者自己執行 `claude` 完成，這些腳本不會碰 claude 的登入資料。

## 用法

每個 `install_<工具>.sh` 都支援同一組選項：

| 選項 | 作用 |
| - | - |
| `-c`、`--check` | 只檢查：工具已安裝（而且版本夠新）就回傳 0，否則回傳 1。不會安裝任何東西 |
| `-f`、`--force` | 即使已經安裝也重新安裝 |
| `-v`、`--version <版本>` | 要安裝的版本，適用於不是從 apt 安裝的工具（go、node、pnpm、golangci-lint、claude） |
| `-h`、`--help` | 顯示用法 |

不加 `--force` 時，如果工具已經安裝、版本也達到要求，腳本什麼都不做，所以重複執行沒有關係。會改動系統的步驟用 `sudo` 執行（或用 root 直接執行）。

```bash
./scripts/install_tmux.sh            # 沒有安裝就安裝
./scripts/install_go.sh -c           # 是否已安裝 Go 1.26.2 以上？
./scripts/install_node.sh -v 24      # Node.js 24 的最新版
```

## 格式

每個腳本都照同樣的結構寫，新增腳本時複製一份現有的來改就好（apt 套件參考 `install_make.sh`，需要下載的參考 `install_go.sh`）：

1. `#!/bin/bash`，接著是說明框：安裝什麼、為什麼需要、`usage:`、`e.g.`。
2. **版本**，放在說明框正下方：`VERSION="..."`（tmux 則是 `REQUIRED="..."`，表示最低可用版本）。要調整就改這裡，並和專案保持一致：

   | 腳本 | 要和哪裡保持一致 |
   | - | - |
   | `install_go.sh` | `web/backend/go.mod` 的 `go` 那一行 |
   | `install_node.sh` | `.github/workflows/react.yaml` 的 `node-version` |
   | `install_pnpm.sh` | `web/frontend/package.json` 的 `packageManager` |
   | `install_golangci_lint.sh` | `.github/workflows/golangci-lint.yaml` 的 `version` |

3. `set -euo pipefail`、`usage()`，然後 `source common.sh`。
4. 用 `while` / `case` 迴圈解析選項（`-x|--long`）；其他參數會印出用法並回傳 1。
5. `tool_version`（印出已安裝的版本，沒裝就什麼都不印）和 `tool_install`。
6. 呼叫 `common.sh` 的 `install_main "<名稱>"`：負責檢查、跳過、安裝、驗證的流程。

`common.sh` 放的是共用函式：訊息（`info` `[+]`、`ok` `[✔]`、`warn` `[!]`、`error` / `die` `Error:`）、`version_ge`、`SUDO`、`apt_install`、`arch_name`、`make_tmp`、`download`、`verify_sha256` 和 `install_main`。
