# 第 2 階段：管理

目標：員工能長期日常使用。可以下班、重新啟動、中斷、解僱、重新聘用、永久刪除、編輯職務；主機或後端重開後自動接回。

範圍：A2–A5、B3–B6。（E5、E6 一度做成 `claufice doctor` 與 `claufice service`，後來依使用者決定拿掉，改由之後的 setup 腳本與 deb 套件處理，見下方「指令列（已拿掉）」。）API 以 `web/openapi.yaml` 為準。

## 實測（claude CLI 2.1.355，2026/12/22）

- 輸入框有沒送出的文字時，第一次 Ctrl+C 清掉文字並顯示「ctrl+c again to exit」，第二次 Ctrl+C 讓 claude 正常結束；`SessionEnd` 的 `reason` 是 `prompt_input_exit`。所以下班不用 `/exit`（實測第 5 點：`/exit` 可能接在殘留的文字後面）。
- 接受信任提示後馬上收到 `SessionStart`。
- `tmux -L <socket> -D` 讓 tmux server 在前景執行，而且沒有 session 時也不會結束，可以直接當 systemd service。

## 員工欄位

`Employee` 多兩個欄位：

- `title`：職稱，顯示在座位上，最多 40 字，可以是空的。
- `onDuty`：應該在上班。上班（start、create、rehire 成功）設 true；下班、解僱、claude 自己結束（`SessionEnd` 且 `reason` 不是 `clear`）設 false。
  - `onDuty` 但 tmux session 不存在：claude 意外結束，前端顯示「出錯：意外結束」，算需要你處理。
  - 後端啟動時，把每個 `onDuty` 但 session 不存在的員工重新上班（`--resume`），這就是開機恢復（B6）。

## 動作

| 動作 | 做法 |
| - | - |
| 下班 B3 | 先設 `onDuty=false`。送 Esc（停下目前的工作、關掉對話框），0.3 秒後 Ctrl+C，0.4 秒後再 Ctrl+C；每 0.2 秒檢查一次，5 秒後 session 還在就 `kill-session`。沒在跑時只設 `onDuty=false`。 |
| 重新啟動 B4 | 下班（有在跑時）再上班，接續同一段對話。 |
| 中斷 B5 | 送 Esc。沒在跑回 409。 |
| 編輯 A2 | 名字、職稱存在 DB；職務說明寫進 `~/office/<id>/CLAUDE.md`（空的就刪掉檔案，最多 64 KB，原子寫入）。claude 在 session 開始時讀 CLAUDE.md，所以要重新啟動才生效。 |
| 解僱 A3 | 下班，資料夾移到 `~/office/.former/<id>-<YYYYMMDD-HHMMSS>`，員工紀錄從 `employees` 移到 `former` bucket（保留 SessionID、TranscriptPath 等）。不刪任何檔案。 |
| 重新聘用 A4 | 資料夾移回 `~/office/<employeeId>`（對話紀錄以這個路徑為 key），紀錄移回 `employees`，接著上班（`--resume`）。原 id 已有員工或資料夾已存在時回 409。上班失敗仍算聘用成功，回 500 和訊息。 |
| 永久刪除 A5 | `confirm` 要等於原本的資料夾名稱（employeeId）。刪掉 `.former` 裡的資料夾和紀錄。`purgeTranscripts` 時再刪 `~/.claude/projects/<路徑轉換>/`（路徑轉換同第 1 階段：原路徑中不是英數字的字元換成 `-`）；目前有員工、或還有別筆離職紀錄用同一個資料夾名稱時，它們共用對話紀錄目錄，所以回 409 拒絕（可以不勾清除對話紀錄再刪）。 |

`~/office/.former` 不會被當成員工資料夾（名稱規則不允許開頭是點）。

## 指令列（已拿掉）

> 2026/12/22：使用者決定拿掉 `claufice doctor`、`claufice service` 與對應的 make 指令，之後會有詳細的 setup 腳本，並用 GitHub CI 在 release 時建出 deb 檔，使用者 curl 下來安裝。下面保留原本的設計，給 setup 腳本參考（尤其是 tmux 獨立成 service、PATH、linger）。

`claufice -c config.yaml` 照舊啟動後端。新增子指令：

### `claufice doctor -c config.yaml`（E5）

逐項列出 `OK` / `WARN` / `FAIL`，有 FAIL 時 exit code 1：

- 設定檔讀得到；`office.root`、`office.dataDir` 能建立、能寫入。
- tmux 找得到，版本 ≥ 3.2（需要 `new-session -e` 與 `-D`）。
- claude 找得到（`office.claudePath`），印出 `claude --version`。
- claude 已登入：`claude auth status` 的 JSON 裡 `loggedIn` 是 true。不讀、不印出任何憑證。
- `backend.port` 能不能綁定；被占用時 WARN（可能是 claufice 自己已經在跑）。
- systemd user manager 可用；`loginctl show-user $USER -p Linger` 不是 yes 時 WARN，提示 `loginctl enable-linger`。
- 安全：帳號密碼還是預設的 `admin` / `0000`、`jwt.secret` 是 `claufice` 或短於 16 字時 WARN；並提醒後端綁定所有介面，要用防火牆、SSH tunnel 或 Tailscale。

### `claufice service install -c config.yaml [--enable]`、`claufice service uninstall`（E6）

寫出兩個 systemd user unit 到 `~/.config/systemd/user/`：

- `claufice-tmux.service`：`ExecStart=<tmux 絕對路徑> -L <office.tmuxSocket> -D`，`Restart=on-failure`。員工的 tmux session 都在這個 service 裡，重啟後端不會帶走它們。
- `claufice.service`：`ExecStart=<claufice 絕對路徑> -c <config 絕對路徑>`，`WorkingDirectory=` 安裝時的目錄（`frontendFilePath` 是相對路徑），`Wants=`、`After=claufice-tmux.service`，`Restart=on-failure`。
- 兩個都帶 `Environment=PATH=<安裝時的 PATH>`（systemd 的 PATH 通常沒有 `~/.local/bin`，找不到 claude），`WantedBy=default.target`。

接著 `systemctl --user daemon-reload`；`--enable` 時再 `systemctl --user enable --now claufice-tmux.service claufice.service`。最後印出 `loginctl enable-linger $USER` 的提示，不自動執行。

如果 `claufice` tmux server 已經在跑（例如之前用 `make run` 啟動過），`claufice-tmux.service` 會啟動失敗；安裝時偵測到就提示先讓員工下班、`tmux -L claufice kill-server`，或之後再 enable。

`uninstall`：`disable --now` 兩個 service（會結束所有員工的 session，先印出警告），刪掉 unit 檔，`daemon-reload`。

Makefile 加 `make doctor`、`make install-service`（都已拿掉）。

## 前端

- 上方列加「離職員工」（`/former`）。
- 座位、名單、辦公室卡片顯示職稱。
- 狀態：`onDuty && !running` 是「出錯：意外結束」，算需要你處理，提供「重新上班」。
- 座位右側「管理」：上班中有「中斷目前工作」、「重新啟動」、「下班」；沒在上班有「上班」；最下面是危險區的「解僱」。
- 解僱對話框：說明會結束 session、資料夾會移到 `~/office/.former/…`、之後可以重新聘用；員工工作中或在等你批准時加上提醒。按鈕是「確認解僱」和「先不要」。解僱後到離職員工頁並顯示提示（資料夾移到哪裡）。
- 編輯資料：名字、職稱、職務說明（CLAUDE.md，等寬字型的大輸入框），提示「重新啟動後生效」；在上班中儲存後提供「現在重新啟動」。
- 離職員工頁：名字、職稱、`~/office/.former/<id>`、解僱日、入職日、大小；「重新聘用」（不能聘用時停用並說明原因）；「永久刪除」要輸入資料夾名稱，可勾選「同時刪除 claude 的對話紀錄」。
