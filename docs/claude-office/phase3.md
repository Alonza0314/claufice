# 第 3 階段：辦公室

目標：打開辦公室就知道誰在做什麼、誰在等你，常見的權限詢問不用進終端機就能處理，手機也能用。

範圍：D1 座位圖、D2 即時狀態、D3 等你處理、D4 快速批准、D6 手機版、D7 活動紀錄、B7 同時上班上限，加上規格狀態表裡的「待查看」。API 以 `web/openapi.yaml` 為準。

## 實測：`PermissionRequest` hook（claude CLI 2.1.355，2026/12/22）

在暫存資料夾用 `--permission-mode manual` 跑真的 claude，請它用 Bash 寫檔：

1. 順序是 `PreToolUse` → `PermissionRequest`。hook 的輸入有 `tool_name`、`tool_input`（Bash 是 `{command, description}`）、`permission_mode`、`permission_suggestions`，**沒有** `tool_use_id`。
2. **hook 還沒回覆時，終端機已經顯示權限對話框。** 兩邊同時可以回答。
3. hook 回 `{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}`：終端機的對話框自己關掉，顯示「Allowed by PermissionRequest hook」，工具照常執行，接著 `PostToolUse`。
4. hook 回 `behavior: "deny"` 加 `message`：工具不執行，終端機顯示「Denied by PermissionRequest hook」和 Reason，claude 讀到 message 後回覆、`Stop`。
5. hook 沒有輸出就結束（exit 0）：對話框留在終端機，照原本的方式回答。這就是「逾時改回終端機」。
6. **使用者先在終端機回答時，hook 程序不會被結束**，會一直等到自己逾時；之後它的輸出沒有作用。所以後端要靠後續事件（`PostToolUse`、`Stop`……）自己把等待中的批准收掉。
7. 對話框出現約 6 秒後，仍然會收到 `Notification`（`permission_prompt`）。在那之前就回答的話不會有這個通知。
8. hook 的 `timeout` 可以設長（測試用 600 秒），claude 會一直等。

## 快速批准（D3、D4）

### hook

hooks 設定檔多一個 `PermissionRequest`，和其他事件分開：

```json
{"type": "command", "timeout": 610,
 "command": "curl -s -f -m 600 -X POST --data-binary @- -H 'Content-Type: application/json' -H \"X-Claufice-Employee: $CLAUFICE_EMPLOYEE\" -H \"X-Claufice-Token: $CLAUFICE_HOOK_TOKEN\" http://127.0.0.1:<port>/internal/hooks/permission || true"}
```

`-f`：後端回錯誤（403、404……）時 curl 不印出回應內容，不會被 claude 當成 hook 的輸出。matcher 是 `*`。

`|| true`：後端沒開、連線中斷時 hook 也正常結束、沒有輸出，對話框留在終端機。已經在上班的員工要重新啟動一次才會用到新的設定。

### `POST /internal/hooks/permission`

驗證方式同 `/internal/hooks`（hook token、員工 id）。讀 `tool_name`、`tool_input`、`session_id`。

- `tool_name` 是 `AskUserQuestion` 或 `ExitPlanMode`：馬上回 204、沒有內容。這兩個是在終端機裡選答案或選計畫要怎麼執行，網頁的允許/拒絕表達不了，交給終端機。
- 其他：建立一筆**等待中的批准**，同時把員工的 `lastEvent` 設成 `PermissionRequest`、`lastEventDetail` 設成 tool_name、`lastEventMessage` 設成摘要，記一筆活動 `approvalRequested`，通知即時頻道。然後**不回覆，一直等**：
  - 使用者在網頁決定 → 回 200 和上面的 hook JSON（allow，或 deny 加 message）。
  - 被收掉（見下方）或等滿 590 秒 → 回 204、沒有內容（對話框留在終端機）。
  - hook 的連線斷了 → 移除這筆。

等待中的批准只存在記憶體；後端重啟時 hook 的 curl 失敗、沒有輸出，對話框還在終端機。每位員工最多 20 筆、全部最多 200 筆，超過時直接回 204。

批准的欄位（`Approval`）：

| 欄位 | |
| - | - |
| `id` | 隨機 16 個十六進位字元 |
| `employeeId`、`employeeName` | |
| `toolName` | |
| `summary` | 一行摘要：Bash 是 `command`；Edit、Write、MultiEdit、NotebookEdit 是 `file_path`（NotebookEdit 是 `notebook_path`）；WebFetch 是 `url`；WebSearch 是 `query`；其他是空字串。最多 300 字 |
| `toolInput` | `tool_input` 的 JSON 文字，排版成縮排格式，最多 16 KB（超過就截斷並加「…」）。前端只當純文字顯示 |
| `createdAt`、`expiresAt` | `expiresAt` = 建立後 590 秒 |

### 收掉等待中的批准

使用者在終端機回答後，hook 不會結束（實測第 6 點），所以後端看到下列情況就把該員工的批准收掉（回 204 給 hook）：

- `PostToolUse` 且 `tool_name` 相同：收掉這位員工最早一筆同工具的批准。
- `UserPromptSubmit`、`Stop`、`StopFailure`、`SessionEnd`：收掉這位員工全部的批准。
- 下班、重新啟動、解僱：收掉這位員工全部的批准。

### API

- `GET /api/approvals`：等待中的批准，最早的在前面。
- `POST /api/approvals/{approvalId}`，body `{"decision": "allow" | "deny", "message": "..."}`（message 選填，最多 500 字，只在 deny 時使用；空的用「使用者在 Claude Office 拒絕了這個動作。」）。
  - 成功回 204。員工的 `lastEvent` 設成 `PermissionDecided`、`lastEventDetail` 設成 `allow` 或 `deny`、`lastEventMessage` 清空；記一筆活動 `approved` 或 `denied`。
  - 找不到（已經在終端機處理、逾時、員工下班）回 404「這個批准已經處理或過期了」。

## 即時狀態（D2）

`GET /api/live`（WebSocket，要登入，檢查 Origin，同終端機）。後端只送文字訊息、不收：

```json
{"type": "changed", "topics": ["employees", "approvals", "events"]}
```

員工、批准或活動紀錄有變化時送出，最多每 200 毫秒合併送一次，`topics` 是這段時間內有變的項目。前端收到後重新讀對應的 API。每 30 秒送一次 WebSocket ping。

`running` 是從 tmux 問的，沒有事件，所以前端連上 `/api/live` 時仍每 10 秒讀一次員工列表（意外結束靠這個發現）；沒連上時照舊每 3 秒輪詢，並自動重連。

## 活動紀錄（D7）

`GET /api/events?limit=N`（預設 50，最多 200），**新的在前面**。存在 bbolt 的 `events` bucket，只留最近 500 筆。

| 欄位 | |
| - | - |
| `id` | 遞增的整數 |
| `at` | 時間 |
| `kind` | 見下表 |
| `employeeId`、`employeeName` | 發生時的名字 |
| `detail` | 補充說明，可以是空的 |

| kind | 何時 | detail |
| - | - | - |
| `hired` | 新增員工成功 | |
| `started` | 上班（start、restart 的上班、開機恢復） | 開機恢復時是 `resume` |
| `stopped` | 下班（stop、restart 的下班） | |
| `exited` | claude 自己結束（`SessionEnd`，reason 不是 `clear`，而且不是我們讓它下班的） | SessionEnd 的 reason |
| `finished` | `Stop` | |
| `failed` | `StopFailure` | |
| `approvalRequested` | 建立等待中的批准 | 工具名稱：摘要 |
| `approved`、`denied` | 在網頁上決定 | 工具名稱 |
| `dismissed`、`rehired`、`deleted` | 解僱、重新聘用、永久刪除 | |

## 待查看

`Employee` 多一個欄位 `unseen`：員工做完了，但你還沒看過。

- 收到 `Stop` 或 `StopFailure` 時，如果這位員工**沒有任何終端機連線**，設 true。
- 打開這位員工的終端機（WebSocket 連上）時設 false。
- 前端：`unseen` 而且最後事件是 `Stop` 或 `Notification`（`idle_prompt`）時，狀態顯示「待查看」（新的狀態 `review`，不算需要你處理、不發通知）。`StopFailure` 仍然是「出錯」。

## 同時上班上限（B7）

設定 `office.maxActive`（整數，0 是不限制，預設 0）。`config/config.go`、`config.yaml`、`docker/config.yaml` 都要加。

- 新增員工、上班、重新聘用時，如果正在跑的 session 數（不含自己）已經 ≥ `maxActive`，回 409「同時上班的人數已達上限（N 人）」。新增員工在建立資料夾**之前**檢查。重新啟動不受限（自己本來就在跑）；重新聘用超過上限時仍算聘用成功、不上班，回 409 和訊息，同第 2 階段上班失敗的處理。
- 開機恢復依建立時間先後恢復，到上限為止；其餘的設 `onDuty=false`，記一筆活動 `stopped`（detail `maxActive`），log 一行。
- `GET /api/employees` 的回應多兩個欄位：`maxActive`（0 = 不限）、`active`（目前在跑的人數）。

## 前端

### 狀態

`status.ts`：

- 新的 `StatusKey` `review`：「待查看」，顏色用品牌深色（`--color-primary-dark`），不算需要你處理。
- `PermissionRequest` → 等你批准，說明是「要使用 <工具>：<摘要>」。
- `PermissionDecided` → 工作中，說明是「已批准，繼續工作」或「已拒絕，等 claude 回應」。
- 終端機提示（`isTerminalPrompt`）也包含 `PermissionRequest`：批准可以在網頁或終端機回答。

### 辦公室總覽：座位圖（D1、D3、D7）

依規格的「畫面規格」：

- 左邊是座位圖：辦公室地板上一排排的桌子，每張桌子有人物、名字、職稱、狀態、正在做的事；最後一張是空桌，點了新增員工。人物反映狀態（Avatar 要加姿勢）：
  - 等你批准、有問題：**舉手**，桌子加紅框（`--color-status-error`）
  - 出錯、意外結束：螢幕變紅
  - 待查看：螢幕亮白
  - 工作中：手放在桌上打字，螢幕亮藍
  - 閒置：**拿著杯子**，螢幕變暗
  - 下班：座位空著，螢幕關閉
- 右邊上面是「等你處理」：等待中的批准（員工、工具、摘要，展開看完整的 `toolInput`，按鈕「允許」「拒絕」，拒絕可以填原因），以及其他需要你處理的員工（「前往處理」）。等最久的在最上面。
- 右邊下面是「剛剛發生」：最近 30 筆活動，用相對時間。
- 上方列顯示「上班中 3 / 5」（有上限時）。

### 手機版（D6）

寬度 ≤ 760px 時，辦公室頁最上面是「等你處理」（可以直接允許、拒絕），下面是精簡的員工列表（頭像、名字、狀態，點了進座位），不顯示座位圖；「剛剛發生」放最後。

### 其他頁面

- 座位頁上方的提示列：有這位員工的等待中批准時，顯示工具、摘要和「允許」「拒絕」，終端機也同時可以回答。
- 鈴鐺：列出等待中的批准（可直接允許、拒絕）和其他需要你處理的員工。
- 桌面通知：新的批准也會通知（標題「<名字>：等你批准」、內文是摘要），點了打開辦公室。
- 新增員工對話框、管理卡片的「上班」：達到上限時停用，並說明原因。
- 即時頻道：`OfficeProvider` 連 `/api/live`，維護員工、批准、活動三份資料。
