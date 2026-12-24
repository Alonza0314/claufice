# 安全

[English](../en/security.md) | 繁體中文

## 辦公室在你的機器上能做什麼

- **能登入辦公室，就等於有這台機器的 shell。** 員工是以你的 Linux 使用者執行的 claude session，座位上的終端機會直接輸入到 session 裡。請像保護 SSH 金鑰一樣保護登入資訊。
- **claufice 監聽所有網路介面**（`backend.port`），使用純 HTTP。請修改預設的 `admin` / `0000` 和 `jwt.secret`，在防火牆擋掉這個埠，並透過 SSH tunnel、Tailscale 或 HTTPS 反向代理連線（見[部署](./deployment.md#從其他機器連到辦公室)）。
- **座位上的 shell 就是一般的 shell**：在這台機器上、以你的使用者、在員工資料夾裡執行。和 claude 不同，裡面沒有任何東西會詢問權限。shell 不會拿到 hook token。
- **檔案分頁只碰得到 `upload/`。** 每個路徑都會檢查，所有檔案操作都經過開在員工 `upload/` 上的 `os.Root`，所以 `..` 和符號連結都到不了外面。下載一律以附件送出（`application/octet-stream`、`nosniff`、sandbox CSP），上傳的 HTML 檔不會在辦公室的網域上當成網頁執行。單次上傳受 `office.maxUploadMB` 限制，但總量不限。
- **資料夾不是隔離。** 所有員工以同一個使用者執行，可以讀到彼此的資料夾以及你家目錄的其他內容。權限（每次詢問、自動改檔案、只規劃）是 claude 自己的權限系統，不是沙箱。不會提供 `bypassPermissions`。
- **claufice 絕不讀取、儲存或轉送你的 claude 登入憑證。** 它執行的是 `claude` CLI，使用你自己的登入。

## Hooks

claude 透過 hooks 回報每位員工在做什麼：寫在 `office.dataDir` 的設定檔讓每個 session 把事件 `POST` 到 `http://127.0.0.1:<port>/internal/hooks`。這個端點不在 `/api` 底下，不需要登入，但需要 hook token（`<dataDir>/hook-token`，權限 0600，隨機產生），並以固定時間比對。

token 是透過環境變數傳給每個 session 的，所以員工有可能讀到它並送出假的狀態事件。因此後端只信任狀態需要的部分：事件只能改變員工的狀態和目前的 session id，而回報的對話紀錄路徑只接受 `~/.claude/projects` 底下的。

## 登入與 API

- **session 放在 cookie。** 登入會設定一個 HttpOnly 的 access token cookie（預設 15 分鐘，`jwt.expiresIn`）、一個只送往 `/api/auth/refresh` 的 HttpOnly refresh token cookie（`jwt.refreshExpiresIn`，30 天），以及一個可讀取的 CSRF cookie，全部都是 `SameSite=Strict`，在 HTTPS 下也是 `Secure`。token 從不出現在回應內容或 `localStorage` 裡，所以被注入的腳本偷不到。遇到 401 時，頁面會先更新 session 一次，失敗才回到登入頁。登出會刪除 cookie；token 不存在伺服器上，所以被複製的 token 在過期前仍然有效。
- **CSRF。** 每個會改變狀態的 `/api` 請求都會送出 `X-CSRF-Token`：值是 CSRF cookie 的內容，綁定帳號（登入前任何值都可以）。
- **WebSocket**（終端機）需要 session cookie，`Origin` 是其他網站時會被拒絕。
- **沒有 CORS。** 後端不送任何 `Access-Control-Allow-*` 標頭，所以只有同源的頁面能呼叫 API。
- **安全標頭**，每個回應都有：嚴格的 `Content-Security-Policy`（所有內容都來自網站本身）、`X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy`、`Permissions-Policy`，以及只在 HTTPS 下送出的 HSTS。
- **登入頻率限制**（`backend.rateLimit`）：限制每個用戶端 IP 的所有嘗試次數，以及每個帳號的失敗次數，超過時回應 429 並附上 `Retry-After`。
- **在反向代理後面時**，把它列在 `backend.trustedProxies`（IP 或 CIDR）：只有這樣才會相信 `X-Forwarded-For`（頻率限制用的用戶端 IP）和 `X-Forwarded-Proto`（HSTS、`Secure` cookie）。

## 刪除

沒有明確的動作就不會刪除任何東西：解僱只是把資料夾移到 `~/office/.former`；永久刪除需要輸入資料夾名稱，而且只會刪除嚴格位於 `~/office/.former` 內的路徑，以及（有勾選時）該資料夾在 `~/.claude/projects` 底下的目錄。
