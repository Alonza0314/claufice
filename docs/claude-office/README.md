# Claude Office 開發規格

來源：claude.ai 上的「Claude Office 開發規格」（整理日期 2026/12/22）。這份是專案內的版本，以這裡為準。

在一台 host 上執行的辦公室網頁。每位員工是 `~/office` 底下的一個資料夾，背後是 host 上真正的 claude CLI session。使用者不用開終端機，就能看狀態和對話。

瀏覽器（TypeScript、xterm.js） → Go 後端（REST、WebSocket、PTY） → tmux（每位員工一個 session） → claude CLI（在員工資料夾中執行）

## 使用者已確定的需求

- 後端用 Go，前端用 TypeScript。
- 不呼叫 Claude API，也不用 Agent SDK。只執行 host 上的 claude CLI。
- 員工資料夾放在 `~/office/<資料夾名稱>`，session 以該資料夾為工作目錄。
- 可以在網頁上直接對話、新增員工、解僱員工。
- 用詞是「解僱」和「離職員工」，不用「畢業」和「校友」。
- 新增員工只填名字、資料夾名稱、權限。沒有職務範本，職務在入職後由使用者直接在對話中交代。

## 已確認的決定（2026/12/22）

原本是「還沒確認的假設」，使用者已回覆：

| 項目 | 決定 |
| - | - |
| 解僱後的資料夾 | 移到 `~/office/.former`，可以重新聘用；永久刪除是另一個動作 |
| 使用人數 | 只有一位管理者，沿用現有的帳號密碼登入（`backend.username` / `password`） |
| 介面 | **只保留網頁終端機**，不做對話泡泡（2026/12/22 改變決定，原本選對話泡泡）。員工需要你處理時（權限詢問、問問題、第一次的信任提示、出錯）一定要通知：頁面內提示、瀏覽器桌面通知、分頁標題的數字、上方列的鈴鐺 |
| 部署方式 | systemd user service；不使用 Docker（2026/12/23 移除 Docker 相關檔案） |

## 架構

```
瀏覽器（TypeScript + xterm.js）
   | REST：員工管理    WebSocket：終端機
Go 後端
   | 每條終端機連線開一個 PTY，執行 tmux attach
tmux（每位員工一個 session，獨立的 service）
   | claude CLI，cwd = ~/office/<資料夾>
   | hooks 把狀態送回 Go 後端
```

- 互動式 CLI 需要 TTY，所以用 PTY（`github.com/creack/pty`），不直接 dup fd 到 WebSocket。
- tmux 持有 session。關閉網頁或重啟 Go 後端時，只能結束 attach 的程序，不能結束 tmux session。
- tmux 要用獨立的 systemd service，否則重啟後端時 systemd 可能一併結束它。登出後仍要執行，需要 `loginctl enable-linger`。
- 執行 session 的這一層包成介面（`internal/runner`），之後可以換成官方的背景 session（`claude --bg`、`claude agents --json`）。

## 網頁動作對應的指令

| 網頁動作 | 後端執行 |
| - | - |
| 第一次上班 | 在 tmux 執行 `claude --session-id <UUID> --permission-mode <模式>` |
| 之後上班、開機恢復 | 在 tmux 執行 `claude --resume <目前的 session ID>` |
| 打開座位 | 在 PTY 執行 `tmux attach -t <員工>` |
| 關掉網頁 | 只結束 attach |
| 中斷 | 送出 Esc |
| 下班 | 確認輸入框是空的，再送出 `/exit` |

權限選項：每次詢問是 `manual`，自動改檔案是 `acceptEdits`，只規劃是 `plan`。

## 員工狀態

同時符合時，取最上面的一種。

| 狀態 | 判斷依據 |
| - | - |
| 等你批准 | `Notification`，類型 `permission_prompt` |
| 出錯 | `StopFailure`，或程序意外結束 |
| 待查看 | `Stop`，而且使用者還沒打開看過 |
| 工作中 | `UserPromptSubmit`、`PreToolUse` |
| 閒置 | `Stop`，而且使用者已經看過 |
| 下班 | `SessionEnd`（原因不是 `clear`），或 tmux session 不存在 |

## CLI 實測結果

以 claude CLI 2.1.354 在 tmux 中測試。測試環境沒有登入帳號，因此沒有得到真正的回覆。

已確認：

1. 新資料夾第一次啟動會詢問是否信任，**預設選項是「No, exit」**。直接送 Enter 會讓 claude 結束。網頁要讓使用者明確選擇，不可以自動代為同意。
2. attach 的程序結束後，tmux 裡的 claude 仍在執行。
3. `--session-id` 指定的 ID 會出現在 hook 的 `session_id`；`--resume` 可以接回原本的對話，ID 不變。
4. **`/clear` 會產生新的 session ID**。舊 ID 先收到 `SessionEnd`，`reason` 是 `clear`；新 ID 再收到 `SessionStart`，`source` 是 `clear`。後端要改存新 ID，不能顯示為下班。
5. 訊息送出後、還沒回覆前按 Esc，原訊息可能回到輸入框。此時送出 `/exit` 會接在原訊息後面，被當成新訊息。
6. 全新環境會先進入首次設定，而且需要連網。環境檢查要確認 host 已完成設定並登入。
7. 對話紀錄存在 `~/.claude/projects/<由工作目錄路徑轉成的名稱>/<session ID>.jsonl`。因此重新聘用時，資料夾要移回原本的路徑。

尚未確認，第 1 階段要先驗證：

- 登入後的 `Stop`、`permission_prompt` 是否如預期觸發。
- 用 `PermissionRequest` hook 在網頁批准時，終端機是否還會顯示提示，逾時後如何處理。
- 信任提示能否在網頁終端機順利完成。
- 注音輸入法的組字與候選字位置在 xterm.js 是否正常。
- `acceptEdits` 是否也會放行部分檔案類指令。畫面目前寫「只有跑指令才詢問」，可能要改。

## 安全規則

- 能使用這個網頁，就等於能操作 host。後端綁定所有介面（使用者決定維持 template 行為），所以要用防火牆擋掉外部連線，遠端使用 Tailscale 或 SSH tunnel。
- WebSocket 要檢查 Origin；API 與 WebSocket 都要登入。
- 資料夾名稱只接受小寫英文、數字、連字號，並確認結果路徑仍在 `~/office` 內。
- 資料夾不是隔離。所有員工共用同一個 Linux 使用者，可能讀到彼此的檔案。
- 不要預設使用 `bypassPermissions`。
- 不要讀取、儲存或轉送使用者的 Claude 登入憑證。

## 開發順序

1. **驗證**：一位員工能在網頁終端機對話、斷線重連，後端重啟也不中斷；需要你處理時會通知。
2. **管理**：新增、下班、解僱、重新聘用、開機恢復、登入。
3. **辦公室**：座位圖、即時狀態、通知、快速批准、手機版。
4. **加分項目**：檔案上傳（[files.md](./files.md)）。

每個階段完成並由使用者確認後，再開始下一階段。第 1 階段的實作細節見 [phase1.md](./phase1.md)。

## 功能表

優先順序：必要、重要、加分。API 路徑依專案慣例放在 `/api` 底下（規格原本的 `/ws/...` 改成 `/api/...`，WebSocket 也一樣，才能共用 session cookie、CSP 與 Vite 的 proxy）。

### 員工管理

| 編號 | 功能 | 要做到什麼 | 畫面 | 後端做法或 API | 優先 | 階段 |
| - | - | - | - | - | - | - |
| A1 | 新增員工 | 只填名字、資料夾和權限；建立後啟動 session，職務直接在對話中交代 | 新增員工 | `POST /api/employees` | 必要 | 2（最簡版提前到 1） |
| A2 | 編輯職務說明 | 選用。想長期保留的職務寫進 CLAUDE.md，也可修改座位上的職稱 | 員工座位 | `PUT /api/employees/:id/profile` | 重要 | 2 |
| A3 | 解僱 | 結束 session，資料夾移到 ~/office/.former，不刪檔 | 解僱員工 | `POST /api/employees/:id/dismiss` | 必要 | 2 |
| A4 | 重新聘用 | 移回原路徑並接續對話；原名稱已有人用時擋下 | 離職員工 | `POST /api/former/:id/rehire` | 重要 | 2 |
| A5 | 永久刪除 | 輸入資料夾名稱才能刪；同時詢問是否清除 ~/.claude 的對話紀錄 | 離職員工 | `DELETE /api/former/:id` | 重要 | 2 |

### 工作階段

| 編號 | 功能 | 要做到什麼 | 畫面 | 後端做法或 API | 優先 | 階段 |
| - | - | - | - | - | - | - |
| B1 | 啟動員工 | 在員工資料夾中，用 tmux 執行 host 上的 claude | 員工座位 | `POST /api/employees/:id/start` | 必要 | 1 |
| B2 | 後端重啟不中斷 | 後端更新或當掉時，員工繼續工作 | 背景 | tmux 使用獨立的 service | 必要 | 1 |
| B3 | 下班 | 結束程序並保留對話，下次上班時接續 | 員工座位 | `POST /api/employees/:id/stop` | 必要 | 2 |
| B4 | 重新啟動 | 卡住或改過設定時，重啟並接續原對話 | 員工座位 | `POST /api/employees/:id/restart` | 必要 | 2 |
| B5 | 中斷目前工作 | 停下正在做的事，不結束 session | 員工座位 | `POST /api/employees/:id/interrupt` | 重要 | 2 |
| B6 | 開機自動恢復 | 主機重開後，把原本在上班的員工接回來 | 背景 | claude --resume，session ID 由 hook 更新 | 必要 | 2 |
| B7 | 同時上班上限 | 限制同時執行的人數，避免用量和記憶體耗盡 | 新增員工 | 設定檔 max_active | 加分 | 3 |

### 對話

| 編號 | 功能 | 要做到什麼 | 畫面 | 後端做法或 API | 優先 | 階段 |
| - | - | - | - | - | - | - |
| C1 | 網頁終端機 | 完整顯示 CLI 畫面，可直接打字、用方向鍵和快捷鍵 | 員工座位 | `WS /api/employees/:id/terminal` | 必要 | 1 |
| C2 | 斷線重連 | 網路中斷或重新整理後，自動接回目前畫面 | 員工座位 | 重新執行 tmux attach | 必要 | 1 |
| C3 | 視窗縮放 | 瀏覽器大小改變時，CLI 跟著重新排版 | 員工座位 | WS 訊息 resize，帶 cols 與 rows | 必要 | 1 |
| C4 | 中文輸入與貼上 | 注音等輸入法正常組字，多行貼上不會提早送出 | 員工座位 | xterm.js，bracketed paste | 必要 | 1 |
| C5 | 多視窗同時看 | 同一位員工可在多個視窗開啟，內容同步 | 員工座位 | 每條連線各自 attach | 重要 | 2 |
| C6 | ~~對話模式~~ | 不做：使用者決定只保留終端機 | — | — | — | — |
| C7 | 上傳檔案 | 上傳檔案、多個檔案或整個資料夾到員工的 `upload/`，可瀏覽、下載、改名搬移、刪除、編輯文字檔（2026/12/24 擴大範圍，見 [files.md](./files.md)） | 員工座位 | `/api/employees/:id/files`… | 重要 | 4 |

### 辦公室與狀態

| 編號 | 功能 | 要做到什麼 | 畫面 | 後端做法或 API | 優先 | 階段 |
| - | - | - | - | - | - | - |
| D1 | 員工總覽 | 列出所有員工；第 2 階段用簡單列表，第 3 階段換成座位圖 | 辦公室 | `GET /api/employees` | 必要 | 2（最簡版提前到 1） |
| D2 | 即時狀態 | 狀態自動更新，不用重新整理 | 辦公室 | `POST /internal/hooks`，前端每 3 秒輪詢 `GET /api/employees`（之後可換 `WS /api/events`） | 必要 | 1（輪詢版） |
| D3 | 等你處理 | 集中列出需要批准的員工，等最久的在最上面 | 辦公室、手機 | `GET /api/approvals` | 重要 | 3 |
| D4 | 快速批准 | 不開終端機就能批准或拒絕；逾時改回終端機處理 | 辦公室、手機 | PermissionRequest hook，`POST /api/approvals/:id` | 重要 | 3 |
| D5 | 通知 | 有人等你處理或出錯時通知：頁面內提示、桌面通知（需要 HTTPS 或 localhost）、分頁標題、鈴鐺 | 全部 | Notification API | 必要 | **1** |
| D6 | 手機版 | 先看誰在等你，再看其他員工 | 手機 | 與桌面版共用 API | 重要 | 3 |
| D7 | 活動紀錄 | 顯示最近的入職、完成、下班等事件 | 辦公室 | `GET /api/events` | 加分 | 3 |

### 安全與部署

| 編號 | 功能 | 要做到什麼 | 畫面 | 後端做法或 API | 優先 | 階段 |
| - | - | - | - | - | - | - |
| E1 | 只開放本機 | 後端綁定所有介面（維持 template 行為）；用防火牆擋外部連線，遠端使用 Tailscale 或 SSH tunnel | 背景 | 部署環境 | 必要 | 1 |
| E2 | WebSocket 來源檢查 | 拒絕其他網站連進終端機 | 背景 | 檢查 Origin | 必要 | 1 |
| E3 | 登入 | 單一管理者；登入後才能使用 API 與 WebSocket | 登入 | 沿用現有 `POST /api/login`，HttpOnly cookie | 必要 | 已有 |
| E4 | 資料夾名稱檢查 | 只接受小寫英文、數字、連字號，不能離開 ~/office | 新增員工 | 後端驗證 | 必要 | 2（提前到 1） |
| E5 | 環境檢查 | 安裝時確認 claude 已登入、tmux 可用 | 安裝腳本 | 之後的 setup 腳本（`claufice doctor` 做過後拿掉） | 重要 | 之後 |
| E6 | 安裝成服務 | 登出或重開機後仍會執行 | 安裝腳本 | 之後的 setup 腳本與 deb 套件：systemd user service，enable-linger（`claufice service` 做過後拿掉） | 必要 | 之後 |

## 畫面規格

設計稿在 claude.ai 的「Claude Office 畫面與功能規劃」。讀不到設計稿時，依照這一節製作。

| 畫面 | 版面與內容 |
| - | - |
| 辦公室總覽 | 上方深藍列：辦公室、離職員工、新增員工。左側是座位圖，每張桌子顯示人物、名字、職稱、狀態、正在做的事，最後一格是空位，點了可新增員工。右側是「等你處理」（可直接批准或拒絕）和「剛剛發生」 |
| 員工座位 | 左側是員工名單與狀態。中間是終端機，上方在需要你處理時顯示提示列。右側依序是員工資料、連線、管理（中斷目前工作、重新啟動、下班、解僱） |
| 新增員工 | 名字、資料夾名稱、權限（每次詢問、自動改檔案、只規劃），按鈕是「建立並開始上班」。建立後打開他的座位 |
| 解僱員工 | 說明會結束 session、資料夾移到哪裡、可以重新聘用。員工還在工作或等待批准時要提醒。按鈕是「確認解僱」和「先不要」 |
| 離職員工 | 列出名字、解僱日、大小，可重新聘用或刪除。永久刪除前要輸入資料夾名稱 |
| 手機版 | 最上面是等待批准的項目，下面是其他員工與狀態 |
| 登入 | 沿用現有登入頁 |

座位上的人物會反映狀態：

- 等你批准：舉手，桌子加紅框
- 出錯：螢幕變紅
- 待查看：螢幕亮白
- 工作中：手放在桌上打字，螢幕亮藍
- 閒置：拿著杯子，螢幕變暗
- 下班：座位空著，螢幕關閉

色票以 `web/frontend/src/index.css` 為準（2026/12/22 換成新的品牌色）：

| 用途 | 顏色 |
| - | - |
| 品牌主色、淺色 | `#B7DDE8`、`#DCEFF5` |
| 品牌深色、次要色、強調色 | `#699EAE`、`#365D6C`、`#8CC8D9` |
| 頁面底色、卡片、邊框 | `#F6FCFD`、`#FFFFFF`、`#CBE3E9` |
| 文字（主要、次要、淡） | `#233F49`、`#416977`、`#699EAE` |
| 工作中 | `#34A89A` |
| 待命 | `#94A3B8` |
| 等你處理 | `#EAB854` |
| 出錯 | `#E57373` |
| 下班 | `#CBD5E1` |
| 漸層 | `#DCEFF5 → #8CC8D9`（淺）、`#416977 → #233F49`（深） |

主視覺與 favicon 在專案根目錄的 `assets/`；前端用的是 `web/frontend/src/assets/claufice-hero.jpg`（由主視覺轉成 JPEG）與 `web/frontend/public/favicon.*`。

介面字型用 Noto Sans TC（系統字型），技術性文字與終端機用 JetBrains Mono（`@fontsource-variable/jetbrains-mono`，打包在前端裡；CSP 只允許同源）。狀態一定要有文字，不能只靠顏色分辨。
