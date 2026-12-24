# 部署

[English](../en/deployment.md) | 繁體中文

claufice 是設計來在你使用 claude 的那台機器上、以你自己的使用者身分執行的：員工是真正的 claude session，用的是你的登入和你的檔案。

可以從 release 的 `.deb` 安裝（請見[從 deb 安裝](../../README-zh.md#從-deb-安裝)），也可以自己建置並執行。一併設定好前置需求的安裝腳本即將推出。

## 第一次執行之前

- tmux 3.2 以上：`tmux -V`
- claude CLI，已完成設定並登入：`claude auth status`
- 已編輯 `config.yaml`：登入帳號密碼、`jwt.secret`，以及不會被清掉的 `db.path`（請見[設定](./configuration.md)）

## 手動執行

```bash
make
make run          # ./build/claufice -c config.yaml
```

員工的 session 跑在它們自己的 tmux server 中（使用 repository 的 `config.yaml` 時是 `tmux -L claufice-dev`）：停止或重啟 claufice 不會結束這些 session，claufice 再次啟動時，會讓所有原本在上班的員工回來上班。

## 以服務執行

為了在登出和重開機後繼續執行，辦公室以兩個 systemd **user** service 執行，兩者分開，重啟後端時才不會連帶結束 session：

| 服務 | 執行內容 |
| - | - |
| tmux server | `tmux -L <office.tmuxSocket> -D`：持有每位員工的 session；`-D` 讓它留在前景，即使沒有任何 session 也持續執行 |
| claufice | `claufice -c <config>`，在 tmux server 之後啟動 |

兩者都需要找得到 claude 的 `PATH`（systemd 的 `PATH` 通常沒有 `~/.local/bin`），而 `loginctl enable-linger $USER` 讓它們不用登入也能執行，並在開機時啟動。

## `.deb` 套件

| 路徑 | 內容 |
| - | - |
| `/usr/bin/claufice` | 後端 |
| `/usr/share/claufice/frontend/` | 網頁 |
| `/usr/share/claufice/config.yaml` | 設定檔範本：前端在 `/usr/share` 底下，資料庫在 `~/.local/share/claufice/claufice.db` |
| `/usr/lib/systemd/user/claufice-tmux.service` | tmux server（`tmux -L claufice -D`） |
| `/usr/lib/systemd/user/claufice.service` | 後端，需要 tmux service 並在它之後啟動；它的 `PATH` 加上了 `~/.local/bin` |

- **你的設定檔**是 `~/.config/claufice/config.yaml`，在 `claufice.service` 第一次啟動時從範本複製過來（權限 0600）；之後套件不會再動它。`office.tmuxSocket` 請維持 `claufice`，也就是 `claufice-tmux.service` 的 socket。
- **安裝**時不會啟用任何服務：請以執行 claude 的使用者執行 `systemctl --user enable --now claufice-tmux.service claufice.service`，以及 `sudo loginctl enable-linger "$USER"`。
- **升級**時會為每個正在執行的使用者重啟 `claufice.service`；`claufice-tmux.service` 和員工的 session 不受影響。
- **移除**時會為每個正在執行的使用者停止並停用兩個服務，員工的 session 也會因此結束。員工的資料夾、`~/.claude` 裡的對話、`~/.config/claufice` 和 `~/.local/share/claufice` 都會保留。
- 日誌：`journalctl --user -u claufice.service`。

### 建置 release

發布一個標籤為 `vX.Y.Z` 的 GitHub release 會執行 `.github/workflows/release_deb.yaml`：它用 `deb/release.sh` 建置 `claufice_X.Y.Z_amd64.deb`，並附加到該 release。要在本機建置：`make deb VERSION=vX.Y.Z`（需要 `dpkg-deb`），會產生 `pkg/claufice_X.Y.Z_<arch>.deb`。

## 從其他機器連到辦公室

claufice 監聽所有網路介面，而且使用純 HTTP。與其直接開放這個連接埠，不如：

- **SSH tunnel**：`ssh -L 9999:localhost:9999 <host>`，然後在你的機器上打開 `http://localhost:9999`（這是安裝版辦公室的連接埠；`make run` 是 `8889`）（因為是 `localhost`，桌面通知可以正常運作）。
- **Tailscale** 或其他私有網路，並對其他所有來源關閉這個連接埠。
- 在前面放一個支援 HTTPS 的 **reverse proxy**：把這個 proxy 加進 `backend.trustedProxies`，登入的頻率限制才會看到真正的用戶端 IP，cookie 也會標記為 `Secure`。Proxy 必須轉送 `/api/employees/*/terminal` 上的 WebSocket upgrade。

在防火牆中對其他所有來源擋掉這個連接埠。請見[安全性](./security.md)。
