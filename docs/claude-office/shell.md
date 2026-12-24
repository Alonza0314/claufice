# 員工座位的 Shell

需求（2026/12/23）：除了 claude 的終端機，也要有能自己手動下指令的地方，而且使用者可以自己加，不只一個。

## 設計

每位員工可以有好幾個 **shell**：在員工資料夾裡執行使用者的 shell，和 claude 的 session 分開。座位頁的終端機上方是分頁：「Claude」、每個 shell 一個分頁（「Shell 1」「Shell 2」……），最後是「＋」新增。

| 項目 | 決定 |
| - | - |
| 跑在哪裡 | 同一個 tmux server（`-L <office.tmuxSocket>`），session 名稱 `<員工 id>_shell_<編號>`。員工 id 只能有小寫英文、數字、連字號，不會有底線，所以不會和任何員工的 session 撞名；`has-session -t =<id>` 是完全比對，也不會把 shell 當成 claude。之後 systemd 也只要管一個 tmux server。 |
| 執行什麼 | 後端環境的 `$SHELL`（沒有就 `/bin/bash`），加 `-l` 以 login shell 執行。工作目錄是員工資料夾。（2026/12/24 修正：服務的 PATH 是 systemd 的精簡版，非 login shell 不會讀 `/etc/profile` 和 `~/.profile`，少了 `/snap/bin` 等路徑，`~/.bashrc` 的 alias（例如 `ls` → `lsd`）會找不到指令。） |
| 滑鼠 | shell 的 tmux session 開 `mouse on`（2026/12/24 修正）：tmux attach 讓 xterm.js 進入 alternate screen，沒有 mouse tracking 時 xterm.js 會把滾輪轉成上下鍵，變成翻 bash 的指令歷史。開了之後滾輪由 tmux 進入 copy mode 捲動歷史（捲回底部自動離開）；在 vim、less 等 alternate screen 程式裡滾輪照樣交給程式。代價是拖曳選取改由 tmux 處理，要給瀏覽器複製得按 Shift（Mac 用 Option，前端開了 `macOptionClickForcesSelection`）。claude 的 session 不開。已經開著的 shell 不會改，要重開 |
| 環境變數 | **不帶** `CLAUFICE_HOOK_TOKEN`、`CLAUFICE_EMPLOYEE`（那是給 claude 的 hooks 用的）。在 shell 裡執行 `claude` 不會回報狀態到辦公室，等於一般的 claude。 |
| 編號 | 從 1 開始；新的 shell 是目前最大的編號 + 1（全部關掉後從 1 重新開始）。編號不重複使用在還開著的 shell 上，分頁名稱因此穩定。 |
| 數量 | 每位員工最多 10 個，超過回 409。 |
| 什麼時候開 | 按「＋」時（`POST`）。WebSocket 只接上已經存在的 shell，不會自己建立。 |
| 和 claude 的關係 | 完全獨立。員工下班時 shell 也能用；上班、下班、重新啟動、中斷都不碰 shell；不算在同時上班上限（`maxActive`）裡；不影響狀態、待查看、通知。 |
| 結束 | 在 shell 裡 `exit`，或按分頁上的「×」（`DELETE`）。解僱時全部結束（資料夾會被搬走）。後端重啟不影響 shell（tmux 持有它）。 |

## API

- `POST /api/employees/{id}/shells`：開一個新的 shell，回 201 `{"number": N}`。員工不存在 404；資料夾不見 500；已經有 10 個 409。
- `GET /api/employees/{id}/shells/{number}`：WebSocket，協定和 `/terminal` 完全相同（伺服器送 binary 畫面輸出；瀏覽器送 `{"type":"input"}`、`{"type":"resize"}` 文字訊息）。要登入、檢查 Origin。員工不存在 404。那個 shell 不存在（已經結束）時，升級後立刻以 1000 "session ended" 關閉，和 shell 結束時一樣。打開 shell **不會**清掉待查看。
- `DELETE /api/employees/{id}/shells/{number}`：結束那個 shell，204（本來就沒有也是 204）；員工不存在 404。
- `Employee.shells`：目前開著的 shell 編號，由小到大（從 tmux 問，不存 DB）。

## 前端

- 座位頁終端機區上方的分頁：「Claude」、每個開著的 shell 一個「Shell N」（依 `employee.shells`），最後是「＋」。
- 「＋」呼叫 `POST`，成功後切到新的分頁。達到 10 個時停用並說明。
- 每個 shell 分頁第一次打開才連線；之後切走也保持連線（隱藏不卸載），切回來畫面還在。
- Shell 分頁上有「×」結束它（要確認）。結束後分頁消失，切回旁邊的分頁。
- Shell 自己結束（`exit`，"session ended"）時，分頁顯示「Shell N 已結束」和「關閉分頁」；不自動重連。網路斷線則照常自動重連。
- 員工下班時，Claude 分頁照舊顯示下班的覆蓋層；shell 分頁照常可用。
- Shell 用和 Claude 一樣的終端機外觀，標題列是 `shell://<id>/<N>`。

## 安全

和 claude 的終端機一樣：能登入辦公室就能在 host 上執行任何指令。差別是 shell **沒有** claude 的權限詢問，打什麼就執行什麼。
