# 第 1 階段：實作約定

目標：一位員工能在網頁終端機上對話，斷線或重新整理後自動接回，後端重啟時員工不中斷；員工需要你處理時會通知。

> 2026/12/22 更新：對話泡泡（C6）拿掉了，只保留終端機。下面關於 `/messages`、`/chat`、transcript 解析的段落已作廢，保留在「實作時的調整」之前只是當作歷史紀錄；以 `web/openapi.yaml` 與程式為準。

範圍：B1、B2、C1–C4、D2（輪詢版）、D5（通知）、E2，加上最簡版的 A1（新增）、D1（列表）、E4（資料夾名稱檢查）。下班、解僱、重新聘用、開機恢復、即時狀態等留到第 2、3 階段。

## 設定（`config/config.go`、`config.yaml`、`docker/config.yaml`）

```yaml
backend:
  port: 8888
  ...
office:                 # 新增的頂層區塊
  root: "~/office"                    # 員工資料夾的上層；~ 展開成家目錄
  dataDir: "~/.local/share/claufice"  # 後端自己的檔案：hooks 設定檔、hook token
  claudePath: "claude"                # claude CLI，用 PATH 找
  tmuxPath: "tmux"
  tmuxSocket: "claufice"              # tmux -L 的名稱，和使用者自己的 tmux 分開
```

- 後端和 template 一樣綁定所有介面（`:<port>`），沒有 `listen` 欄位（見下方「實作時的調整」）。
- `office` 各欄位沒填時用上面的預設值。

## 員工（bbolt，bucket `employees`，key 是 id）

```go
type Employee struct {
    ID             string    `json:"id"`             // = 資料夾名稱 = tmux session 名稱
    Name           string    `json:"name"`           // 顯示名稱，1–40 字
    PermissionMode string    `json:"permissionMode"` // manual | acceptEdits | plan
    SessionID      string    `json:"sessionId"`      // 目前的 claude session ID，"" 表示還沒啟動過
    TranscriptPath string    `json:"-"`              // hook 告訴我們的 transcript_path；不回給前端
    LastEvent      string    `json:"lastEvent"`      // 最後一個 hook 事件名稱
    LastEventAt    time.Time `json:"lastEventAt"`
    CreatedAt      time.Time `json:"createdAt"`
}
```

API 回應另外帶 `running bool`：tmux session 是否存在（每次查詢時問 tmux，不存進 DB）。

資料夾名稱（id）規則：`^[a-z0-9][a-z0-9-]{0,39}$`；`filepath.Join(root, id)` 清理後的路徑必須在 root 底下；資料夾已存在、或 id 已有員工時回 409。

## Runner（`internal/runner`）

執行 session 的介面，之後可以換成 `claude --bg`：

```go
type StartOptions struct {
    ID      string   // tmux session 名稱
    Dir     string   // 工作目錄
    Command []string // 完整指令，例如 ["claude", "--session-id", "...", "--permission-mode", "manual", "--settings", "..."]
    Env     map[string]string
    Cols, Rows int   // 初始大小，0 用 120x40
}

type Runner interface {
    Start(opts StartOptions) error
    Exists(id string) bool
    Stop(id string) error                            // kill-session；第 1 階段只在測試用
    Attach(id string, cols, rows uint16) (Attachment, error)
    Paste(id string, text string) error              // 用 bracketed paste 貼進輸入框，不送 Enter
    SendKeys(id string, keys ...string) error        // tmux send-keys，例如 "Enter"、"Escape"
}

type Attachment interface {
    io.ReadWriteCloser                    // PTY：讀到畫面輸出，寫入鍵盤輸入
    Resize(cols, rows uint16) error
}
```

tmux 實作：
- 所有指令都帶 `-L <tmuxSocket>`。
- Start：`tmux -L claufice new-session -d -s <id> -c <dir> -x <cols> -y <rows> -e K=V ... -- <command...>`。設 `set-option -t <id> status off`（tmux 狀態列會出現在網頁終端機裡，關掉）。
- Attach：用 `github.com/creack/pty` 執行 `tmux -L claufice attach-session -t <id>`，環境帶 `TERM=xterm-256color`。Close 時只結束 attach 程序（送 SIGHUP / 關 PTY），**絕不** kill session。
- Paste：`tmux load-buffer -b claufice-<id> -`（stdin 送文字）再 `paste-buffer -p -d -b claufice-<id> -t <id>`（`-p` 是 bracketed paste，多行不會提早送出）。
- 後端結束時不碰 tmux session（B2）。tmux server 由 `new-session -d` 自己 daemonize；systemd 下的獨立 service 是第 2 階段（E6）的事。

## 啟動指令

- 第一次（`SessionID == ""`）：產生 UUID 存起來，執行 `claude --session-id <uuid> --permission-mode <mode> --settings <dataDir>/hooks-settings.json`。
- 之後：`claude --resume <SessionID> --permission-mode <mode> --settings <dataDir>/hooks-settings.json`。
- 環境變數（tmux `-e`）：`CLAUFICE_EMPLOYEE=<id>`、`CLAUFICE_HOOK_TOKEN=<token>`。
- 已經在跑（`Exists`）時 start 回 409。

信任提示：新資料夾第一次啟動，claude 會問是否信任，預設是「No, exit」。後端**不能**代為回答；使用者要在網頁終端機自己選。對話頁在員工還沒有 `SessionStart` 事件時，提示使用者切到終端機處理。

## Hooks

後端啟動時寫出 `<dataDir>/hooks-settings.json`（0600）和 `<dataDir>/hook-token`（0600，不存在才產生，32 bytes 隨機 hex）。設定檔內容：對這些事件各掛一個 command hook：
`SessionStart`、`SessionEnd`、`UserPromptSubmit`、`PreToolUse`、`Notification`、`Stop`、`StopFailure`。

```sh
curl -s -m 2 -X POST --data-binary @- -H 'Content-Type: application/json' \
  -H "X-Claufice-Employee: $CLAUFICE_EMPLOYEE" -H "X-Claufice-Token: $CLAUFICE_HOOK_TOKEN" \
  http://127.0.0.1:<backend.port>/internal/hooks >/dev/null 2>&1 || true
```

（`PreToolUse` 的 matcher 用 `"*"`；`timeout` 設 5 秒。hook 不能擋住 claude，所以一律 `|| true`、不輸出。）

`POST /internal/hooks`：
- 不在 `/api` 底下，不用 session cookie 與 CSRF；用 `X-Claufice-Token` 比對（constant time），錯了回 403。
- body 是 claude 的 hook JSON，讀 `hook_event_name`、`session_id`、`transcript_path`、`source`、`reason`、`notification_type`。
- `SessionStart`：更新員工的 `SessionID` 與 `TranscriptPath`（`/clear` 後 ID 會變，見 README 的實測第 4 點）。
- `SessionEnd` 且 `reason == "clear"`：不當成下班，只記事件。
- 每個事件都更新 `LastEvent`、`LastEventAt`。
- 回 204。
- `TranscriptPath` 還沒有時（沒收到過 SessionStart），用 `~/.claude/projects/<cwd 轉換>/<SessionID>.jsonl` 推算：cwd 的絕對路徑中，每個不是英數字的字元換成 `-`。

## REST（全部在 authGroup，要登入）

| 方法與路徑 | 說明 | 回應 |
| - | - | - |
| `GET /api/employees` | 列出員工，依 createdAt 排序 | `{employees: Employee[]}` |
| `POST /api/employees` | `{name, folder, permissionMode}`：建立資料夾和紀錄，接著 start | 201 `Employee` |
| `GET /api/employees/{id}` | 一位員工 | `Employee`，404 |
| `POST /api/employees/{id}/start` | 啟動 | 200 `Employee`，409 已在跑 |
| `POST /api/employees/{id}/messages` | `{text}`：Paste 進輸入框，再送 Enter。text 不能是空的，上限 100 KB | 202 `{message}`，409 沒在跑 |

錯誤一律 `{message}`。

## WebSocket（GET、在 authGroup、要登入）

兩條都用 `github.com/coder/websocket`。它預設拒絕 Origin 和 Host 不同的連線（E2），不要關掉這個檢查（不要設 `InsecureSkipVerify`）。Vite dev proxy 用 `changeOrigin` 會改 Host，所以 `vite.config.ts` 要把 WebSocket 的 Origin 一起改成 target。

瀏覽器拿不到握手失敗的狀態碼，所以前端連線失敗時先呼叫一次 `api.getMe()`（401 會觸發 apiClient 的續期或登出），再重連。

### `GET /api/employees/{id}/terminal`

- 員工沒在跑：握手前回 409。
- 連上後每條連線各自 `Attach`（多視窗同時看，C5 免費得到）。
- 伺服器 → 瀏覽器：**binary** frame，原始的終端機輸出位元組。
- 瀏覽器 → 伺服器：**text** frame，JSON：
  - `{"type":"input","data":"<字串>"}`：寫進 PTY。
  - `{"type":"resize","cols":120,"rows":40}`：`Attachment.Resize`。
- 第一個 resize 之前用 120×40 attach。
- 任一方向出錯或 tmux session 結束：關閉連線（close code 1000，reason `"session ended"`）。前端看到 `"session ended"` 就停止重連，改顯示「沒在上班」。

### `GET /api/employees/{id}/chat`

- 員工不需要在跑（看歷史對話）。沒有 SessionID 時直接送一個空的 `snapshot`，之後等 SessionStart。
- 伺服器 → 瀏覽器，text frame，JSON：
  - `{"type":"snapshot","messages":[ChatMessage...]}`：連上時，整份 transcript 解析後的訊息。
  - `{"type":"append","messages":[ChatMessage...]}`：之後新增的訊息。
  - `{"type":"reset"}`：SessionID 變了（例如 `/clear`），之後會再送一次 snapshot。
  - `{"type":"status","running":true,"lastEvent":"Stop"}`：每 2 秒或有變化時送。
- 瀏覽器 → 伺服器：不送東西（傳訊息用 REST 的 `/messages`）。

ChatMessage（`internal/transcript`）：

```go
type ChatMessage struct {
    ID        string    `json:"id"`        // transcript 那一行的 uuid；同一行拆成多則時加 "#<n>"
    Role      string    `json:"role"`      // "user" | "assistant" | "tool"
    Kind      string    `json:"kind"`      // "text" | "tool_use" | "tool_result"
    Text      string    `json:"text"`      // 文字；tool_use 是工具的一行摘要；tool_result 是截短後的輸出
    ToolName  string    `json:"toolName,omitempty"`
    IsError   bool      `json:"isError,omitempty"`
    Timestamp time.Time `json:"timestamp"`
}
```

解析規則見 `internal/transcript` 的說明。只取 `type` 是 `user` / `assistant` 而且 `isSidechain` 不是 true 的行；`thinking` 不顯示。

## 前端

- 依賴：`@xterm/xterm`、`@xterm/addon-fit`。
- 路由：
  - `/`：辦公室。員工列表（名字、資料夾、在不在上班、最後事件），加上「新增員工」表單（名字、資料夾名稱、權限：每次詢問 / 自動改檔案 / 只規劃，按鈕「建立並開始上班」），建立後導到座位。
  - `/employees/:id`：員工座位。上方是名字與狀態，「上班」按鈕（沒在跑時）；中間分頁「對話」（預設）與「終端機」。
- 對話：泡泡列表（使用者靠右，員工靠左，工具呼叫與結果是收合的小卡），下方輸入框。Enter 送出、Shift+Enter 換行；**輸入法組字中（`isComposing` 或 keyCode 229）按 Enter 不能送出**。
- 終端機：xterm.js + fit addon。視窗大小改變時送 resize。斷線後以 1、2、4… 最多 10 秒退避重連。
- 狀態一定有文字，不能只靠顏色。顏色用 README 的色票。
- 一切呼叫都走 `api`（`apiClient.ts`），WebSocket 網址用 `apiBaseUrl.replace(/^http/, 'ws')`。

## 實作時的調整

和上面的約定不同、以程式為準的地方：

- tmux 目標一律寫成 `=<id>`（session）或 `=<id>:`（pane），避免 `bob` 被當成 `bobby` 的前綴比對到。
- 有 SessionID 但 transcript 檔還不存在時（例如第一次上班在信任提示選了 No），下次上班仍用 `--session-id <同一個 ID>`，不用 `--resume`，否則會永遠啟動失敗。
- 不加 `backend.listen`：使用者決定維持 template 的行為，綁定所有介面。E1（只開放本機）改由部署環境處理（防火牆、只透過 SSH tunnel 或 Tailscale 連線）。hook 的網址固定是 `127.0.0.1:<port>`。
- hook 送來的 `transcript_path` 只接受 `~/.claude/projects` 底下的 `.jsonl`。hook token 在員工的 session 裡看得到，不檢查的話員工可以讓對話頁去讀任意檔案。
- `POST /internal/hooks`：token 錯 403、JSON 錯或缺 `hook_event_name` 400、沒有這位員工 404；body 上限 32 MB（`PreToolUse` 可能帶整個檔案）。
- 新增員工時如果啟動失敗，員工和資料夾都保留，回 500，使用者可以再按上班。
- `lastEventAt` 在收到第一個 hook 之前不出現在 JSON 裡；`lastEvent` 是 `""`。
- 終端機 attach 失敗時以 1011 `"attach failed"` 關閉。
- 前端多了 `@types/node`（`vite.config.ts` 的型別檢查需要）。

## 只保留終端機（2026/12/22）

- 拿掉 `GET /api/employees/{id}/chat`、`POST /api/employees/{id}/messages` 與 transcript 解析；`TranscriptPath` 仍存著，只用來決定上班時用 `--resume` 還是 `--session-id`。
- 多掛 `PostToolUse` hook：批准權限、工具跑完後，狀態馬上離開「等你處理」。
- Employee 多兩個欄位：`lastEventDetail`（Notification 的 `notification_type`；PreToolUse / PostToolUse 的工具名稱）與 `lastEventMessage`（Notification 的訊息，最多 300 字）。
- 前端狀態（`src/components/employeeStatus/status.ts`）：`permission_prompt` 等你批准、`elicitation_dialog` 等你回答、`AskUserQuestion` 有問題問你、還沒有任何 hook 的上班中是等你確認（信任提示）、`StopFailure` 出錯；`idle_prompt` 只是等你下一步，不通知。
- 通知：全站共用一個每 3 秒輪詢的 watcher；員工新進入「需要你處理」時，跳頁面內提示、桌面通知（在別頁或分頁不在前景時）、分頁標題 `(N) Claude Office`、上方列鈴鐺數字。座位頁在終端機上方顯示提示列並把焦點移到終端機。
- 已經在上班的員工要重新上班一次，才會套用新的 hooks 設定（`PostToolUse` 與新欄位）。
