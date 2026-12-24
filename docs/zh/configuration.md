# 設定

[English](../en/configuration.md) | 繁體中文

claufice 讀取一個 YAML 檔，用 `-c` 指定：

```bash
./build/claufice -c config.yaml
```

Repository 裡的 [config.yaml](../../config.yaml) 是從原始碼執行時用的設定檔。新增的欄位要同時加進它和 `web/backend/config/config.go`。

## backend

| 欄位 | config.yaml 中的預設值 | |
| - | - | - |
| `username` / `password` | `admin` / `0000` | 唯一的登入帳號。**兩個都要改。** |
| `port` | `8889` | 要監聽的連接埠，綁定所有網路介面。安裝版的辦公室（`.deb`、`install.sh`）使用 `9999`，因此可以同時執行 `make run`。 |
| `jwt.secret` | `claufice` | 用來簽署 session token。**請使用夠長的隨機字串**（至少 16 個字元）；更改後所有人都會被登出。 |
| `jwt.expiresIn` | `15m` | access token（session cookie）的有效期限。網頁會自動更新它。 |
| `jwt.refreshExpiresIn` | `720h` | 一次登入能維持多久，不必重新登入。 |
| `db.type` | `bbolt` | 唯一支援的資料庫類型。 |
| `db.path` | `~/office_dev/claufice.db` | 資料庫：員工、離職員工、狀態。安裝版的辦公室使用 `~/.local/share/claufice/claufice.db`。開頭的 `~` 代表你的家目錄；避免使用 `/tmp`，重開機時會被清空。 |
| `frontendFilePath` | `build/frontend` | 建置好的網頁前端。相對路徑以工作目錄為基準。 |
| `trustedProxies` | `[]` | 信任其 `X-Forwarded-For` / `X-Forwarded-Proto` 的 reverse proxy（IP 或 CIDR）。除非 claufice 在 proxy 後面，否則留空。 |
| `rateLimit.loginPerIP` / `loginIPWindow` | `20` / `1m` | 每個用戶端 IP 在每個時間窗內可嘗試登入的次數。 |
| `rateLimit.loginFailuresPerUsername` / `loginFailureWindow` | `5` / `15m` | 每個帳號在每個時間窗內可失敗登入的次數；登入成功會重新計算。 |

## office

每個欄位都是選填；沒填的欄位使用預設值。

| 欄位 | 預設值 | |
| - | - | - |
| `root` | `~/office` | 每位員工一個資料夾；被解僱的員工移到 `<root>/.former`。Repository 的 `config.yaml`（`make run`）設為 `~/office_dev`，讓從原始碼建置的版本和安裝版辦公室的 `~/office` 分開。 |
| `dataDir` | `~/.local/share/claufice` | claufice 自己的檔案：claude hooks 的設定和 hook token。Repository 的 `config.yaml` 設為 `~/.local/share/claufice-dev`。 |
| `claudePath` | `claude` | claude CLI，從 `PATH` 中尋找。 |
| `tmuxPath` | `tmux` | tmux 執行檔，從 `PATH` 中尋找。 |
| `tmuxSocket` | `claufice` | tmux socket 名稱（`tmux -L claufice`），和你自己的 tmux 分開。Repository 的 `config.yaml` 設為 `claufice-dev`；安裝版的辦公室必須維持 `claufice`，也就是 `claufice-tmux.service` 的 socket。 |
| `maxActive` | `0` | 同時能上班（有執行中的 session）的員工人數；`0` 表示沒有上限。超過上限時，新增員工、上班和重新聘用會回應 409；重新啟動不受限制；開機時，最早上班的員工依序恢復到上限為止，其餘的改為下班。 |
| `maxUploadMB` | `1024` | 單次上傳到員工 `upload/` 資料夾（**檔案** 分頁）的大小上限，單位 MiB；超過會回應 413。 |

`root` 和 `dataDir` 開頭的 `~` 代表你的家目錄。

要從 shell 查看員工的 session：`tmux -L claufice ls`、`tmux -L claufice attach -t <folder>`（用 `Ctrl-b d` 離開，絕對不要用 `exit`）；`make run` 則用 `-L claufice-dev`。

## logger

| 欄位 | 預設值 | |
| - | - | - |
| `level` | `info` | `debug`、`info`、`warn` 或 `error`。 |
