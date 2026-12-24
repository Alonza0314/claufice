# claufice 的 .deb

[English](./README.md) | 繁體中文

Debian 套件如何建置、會安裝什麼，以及 claufice 執行後把設定檔、資料庫和其他檔案放在哪裡。

## 這個資料夾

```
deb/
├── release.sh                      建置套件：./deb/release.sh v1.2.3
└── claufice/                       套件根目錄的範本
    ├── DEBIAN/
    │   ├── control                 套件資訊（<version> 和 <arch> 由 release.sh 填入）
    │   ├── postinst                安裝 / 升級之後執行
    │   └── prerm                   移除 / 升級之前執行
    └── usr/lib/systemd/user/
        ├── claufice-tmux.service   持有員工 session 的 tmux server
        └── claufice.service        網頁後端
```

## 建置

| 方式 | 指令 | 產出 |
| - | - | - |
| 發布 release 時 | 發布一個標籤為 `vX.Y.Z` 的 GitHub release：`.github/workflows/release_deb.yaml` 會執行 `release.sh`，並把套件附加到該 release | `claufice_X.Y.Z_amd64.deb` |
| 在本機 | `make deb VERSION=vX.Y.Z`（需要 `dpkg-deb`） | `pkg/claufice_X.Y.Z_<arch>.deb` |

`release.sh` 會先執行 `make`，再於 `pkg/` 底下組出套件根目錄：

1. 執行檔、建置好的前端，以及兩個 user service；
2. 設定檔範本：repository 的 `config.yaml` 加上三處修改，修改後會檢查：
   - `frontendFilePath: "/usr/share/claufice/frontend"`
   - `db.path: "~/.local/share/claufice/claufice.db"`（取代 `make run` 的 `~/office_dev/claufice.db`）
   - `port: 9999`（`make run` 維持 8889，讓從原始碼建置的版本可以和安裝版的辦公室同時執行）
3. `DEBIAN/`，填入版本、架構和 `Installed-Size`；
4. `dpkg-deb --root-owner-group --build`：所有檔案的擁有者都是 root，目錄 0755，檔案 0644（執行檔 0755）。

相依套件：`tmux (>= 3.2)`、`curl`（claude hooks 透過它回報）、`systemd`。claude CLI 不是相依套件：它是每個使用者各自安裝的，不經過 apt。

## 套件會安裝的東西

| 路徑 | 內容 |
| - | - |
| `/usr/bin/claufice` | 後端 |
| `/usr/share/claufice/frontend/` | 網頁 |
| `/usr/share/claufice/config.yaml` | 設定檔範本。執行中的辦公室從不讀取它：每個使用者會拿到一份複本（見下方） |
| `/usr/lib/systemd/user/claufice-tmux.service` | `tmux -L claufice -D`：員工的 session，與後端分開，重啟或升級後端時才不會結束它們 |
| `/usr/lib/systemd/user/claufice.service` | `claufice -c ~/.config/claufice/config.yaml`；需要 tmux service，並在它之後啟動 |
| `/usr/share/doc/claufice/copyright` | 授權條款 |

兩個服務都是 systemd **user** service：它們以辦公室所使用的 claude 登入的那位使用者身分執行，`PATH` 會加上 `~/.local/bin`（claude 通常安裝在那裡）。

## 你的檔案在哪裡

claufice 執行時寫入的所有東西，都在執行它的使用者的家目錄裡。這些都不屬於套件：升級不會動它們，`apt remove` / `apt purge` 也不會刪除它們。

| 內容 | 位置 | 建立時機 |
| - | - | - |
| **設定檔** | `~/.config/claufice/config.yaml`（0600：裡面有登入帳號密碼和 JWT secret） | `claufice.service` 第一次啟動時，若不存在就從 `/usr/share/claufice/config.yaml` 複製過來 |
| **資料庫**（員工、離職員工、狀態、session） | `~/.local/share/claufice/claufice.db`（`db.path`） | 第一次啟動時 |
| Hooks 設定和 hook token | `~/.local/share/claufice/`（`office.dataDir`）：`hooks-settings.json`、`hook-token` | 第一次啟動時 |
| 員工的資料夾 | `~/office/<folder>`（`office.root`） | 新增員工時 |
| 被解僱的員工 | `~/office/.former/` | 解僱時 |
| 對話 | `~/.claude/projects/<folder path>/<session id>.jsonl` | 由 claude 自己建立 |
| 日誌 | 使用者的 journal：`journalctl --user -u claufice.service` | — |

- **要修改設定**，請編輯 `~/.config/claufice/config.yaml`，然後執行 `systemctl --user restart claufice.service`。對已經有設定檔的使用者來說，編輯 `/usr/share/claufice/config.yaml` 沒有任何作用。
- `office.tmuxSocket` 請維持 `claufice`：這是 `claufice-tmux.service` 的 socket。
- 要用全新的設定檔重來，刪除 `~/.config/claufice/config.yaml` 後重啟 `claufice.service`。

## 安裝、升級、移除

Repository 根目錄的 `install.sh` 和 `uninstall.sh` 會幫你完成這些事（用 curl 下載，不需要 clone）；下表是套件本身做的事。

| 步驟 | 套件做的事 |
| - | - |
| 安裝 | 複製檔案，不啟用任何服務：由執行 claude 的使用者執行 `systemctl --user enable --now claufice-tmux.service claufice.service`，以及 `sudo loginctl enable-linger "$USER"`，讓它在登出後和開機時繼續執行。第一次安裝時 `postinst` 會印出這些步驟，除非是 `install.sh` 執行它（`CLAUFICE_INSTALLER`）：這時腳本會自己完成這些步驟 |
| 升級 | `postinst` 會為每個有執行中 user manager 的使用者重新載入 systemd，若該使用者的 `claufice.service` 正在執行就重啟它。`claufice-tmux.service` 不會重啟，所以員工會繼續工作 |
| 移除 | `prerm` 會為每個正在執行的使用者停止並停用兩個服務，員工的 session 也會因此結束。「你的檔案在哪裡」中的所有檔案都會保留 |

要移除所有東西，在 `sudo apt remove claufice` 之後，以該使用者執行：

```bash
rm -rf ~/.config/claufice ~/.local/share/claufice   # 設定檔、資料庫、hook token
# ~/office（員工的資料夾）和 ~/.claude/projects（對話）只有在你也想刪掉時才刪
```
