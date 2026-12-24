# 開發

[English](../en/development.md) | 繁體中文

Go（gin）後端與 React（Vite、TypeScript）前端。後端同時提供 `/api` 底下的 API 和建置好的前端，所以兩者同源。修改程式碼的慣例在 [CLAUDE.md](../../CLAUDE.md)；產品規格和各階段的設計筆記在 [claude-office/](../claude-office/README.md)。

## 環境

| 工具 | 版本 |
| - | - |
| 作業系統 | Ubuntu 25.04 |
| Go | 1.26.2 |
| Node.js | v22.23.3 |
| pnpm | 12.30.1，透過 corepack，版本由 `web/frontend/package.json` 的 `packageManager` 固定 |
| tmux | 3.2 以上（使用 3.6） |
| claude CLI | 已登入；只有實際試用辦公室時需要（測試用的是假的 claude） |

每台機器做一次：`corepack enable pnpm`。

## 從原始碼建置與執行

```bash
git clone https://github.com/Alonza0314/claufice.git
cd claufice
corepack enable pnpm      # once per machine

make                      # builds ./build/claufice and the web frontend into build/
make run                  # ./build/claufice -c config.yaml
```

第一次執行前先編輯 [config.yaml](../../config.yaml)：登入帳號密碼和 `jwt.secret`（見[設定](./configuration.md)）。然後打開 `http://localhost:<backend.port>`（`config.yaml` 裡是 8889）。它與安裝好的辦公室互不干擾：員工在 `~/office_dev`（資料庫也在這裡，`~/office_dev/claufice.db`），自己的檔案在 `~/.local/share/claufice-dev`，使用 `claufice-dev` 這個 tmux socket。

## Make

| 工作 | 指令 |
| - | - |
| 建置後端 + 前端（輸出到 `build/`） | `make` |
| 只建置後端 / 只建置前端 | `make backend` / `make frontend` |
| 執行 | `make run`（在 `config.yaml` 的 `backend.port` 提供服務） |
| 重新產生 API client | `make openapi`（在 Docker 裡執行 openapi-generator） |
| Go modules | `make tidy` |
| 後端 lint | `make lint` |
| 刪除 `build/` 和資料庫 | `make clean` |

`web/backend` 底下以 `//go:embed` 嵌入的檔案，和 `.go` 檔一樣會觸發重新建置。

上方列名稱下面的版本號在建置時決定：release（`deb/release.sh vX.Y.Z`）顯示 `vX.Y.Z`，其他建置顯示最新的 `vX.Y.Z` tag 加上 commit，例如 `v0.2.1-37ba7ee`。版本號改變時 `make frontend` 會重新建置；也可以用 `APP_VERSION=... make` 自己指定。

## 前端熱重載

先執行後端（`make backend && make run`），然後在 `web/frontend`：

```bash
VITE_DEV_API_TARGET=http://localhost:8889 pnpm dev
```

Vite 會把 `/api`（包括 WebSocket）代理到 `VITE_DEV_API_TARGET`，預設是 `http://localhost:8888`；請設成你的 `backend.port`。

## 專案結構

| 路徑 | 內容 |
| - | - |
| `web/openapi.yaml` | API 規格：所有端點的唯一依據 |
| `web/backend/cmd/` | `claufice` 指令（啟動伺服器） |
| `web/backend/internal/api_*.go` | 路由和 gin handler，每個領域一個檔案（`api_employee.go`、`api_former.go`、`api_hook.go`……） |
| `web/backend/internal/employee_ws.go` | 終端機的 WebSocket |
| `web/backend/internal/processor/` | 商業邏輯（`office.go`：新增員工、上班、hooks；`manage.go`：下班、解僱、重新聘用……） |
| `web/backend/internal/runner/` | session runner 介面和它的 tmux 實作 |
| `web/backend/internal/context/` | 狀態與儲存（bbolt） |
| `web/backend/model/` | 請求 / 回應的 struct |
| `web/frontend/src/api/` | 產生出來的 typescript-axios client：絕不要手動修改 |
| `web/frontend/src/apiClient.ts` | 每個頁面使用的 `api` 實例（CSRF 標頭、401 處理） |
| `web/frontend/src/office/` | 共用的辦公室監看：輪詢、誰需要你、通知 |
| `web/frontend/src/page/<name>/` | 每個頁面一個資料夾：`office`、`employee`（座位）、`former`、`login` |
| `web/frontend/src/components/` | 共用元件（上方列、人物、狀態標籤、對話框、提示訊息……） |
| `config.yaml` | 從原始碼執行用的設定檔，與 `web/backend/config/config.go` 保持一致 |
| `docs/` | 這些文件（`docs/zh/`，英文版在 `docs/en/`）；`docs/claude-office/` 放規格和各階段筆記 |

## 新增 API

1. 在 `web/openapi.yaml` 新增或修改路徑和 schema。需要登入的路徑加上 `security: [ { cookieAuth: [] } ]`。
2. 執行 `make openapi` 重新產生 `web/frontend/src/api`。
3. 後端：請求 / 回應的 struct 放 `model/`，邏輯放 `processor/`，handler 放 `internal/api_<area>.go` 並用 `withLogging` 包起來，在 `addServices`（`internal/backend.go`）註冊。
4. 前端：透過 `apiClient.ts` 的 `api` 呼叫，用 `extractErrorMessage` 顯示錯誤。

## 測試與檢查

一個變更要完成前，以下全部都要通過：

```bash
cd web/backend && go build ./... && go vet ./... && go test ./...
make lint
cd web/frontend && pnpm build && pnpm lint
```

後端測試會真的執行 tmux，每個測試使用一次性的 socket、暫存資料夾和假的 `claude` 腳本：絕不會碰到 `~/office`、`~/.claude` 或 `claufice` socket。

CI（`.github/workflows/`）會執行 Go 的建置與測試、golangci-lint、前端建置，並檢查 commit 訊息是否符合 [Conventional Commits](https://www.conventionalcommits.org/)（`feat:`、`fix:`、`docs:`、`chore:`……）。

## 前端相依套件

| 工作 | 指令（在 `web/frontend`） |
| - | - |
| 完全照鎖定的版本安裝 | `pnpm install --frozen-lockfile`（`make` 和 CI 執行的就是這個） |
| 新增 / 升級相依套件 | `pnpm add <name>@<version>`（建置工具加 `-D`），然後把 `package.json` 和 `pnpm-lock.yaml` 一起 commit |
| 為什麼有這個套件 | `pnpm why <name>` |

`web/frontend/pnpm-workspace.yaml` 裡的設定讓有毒的套件更難混進來：

- **鎖定版本。** 安裝使用 `--frozen-lockfile`：完全照 `pnpm-lock.yaml` 裡的版本和 checksum。
- **一天內的新版本不裝。** `minimumReleaseAge: 1440`：發布不到 24 小時的版本不會安裝。
- **不執行相依套件的腳本。** 安裝腳本（`postinstall`……）只有在 `allowBuilds` 底下設為 `true` 的套件才會執行。
- **不接受特殊來源的子相依。** `blockExoticSubdeps: true`：不接受 git 或 tarball URL 的相依套件。
- **嚴格的結構。** 程式碼只能 import `package.json` 有宣告的套件。

網頁介面只載入同源的檔案（CSP）：字型和圖片都打包在前端裡（`@fontsource-variable/jetbrains-mono`、`src/assets/`）。
