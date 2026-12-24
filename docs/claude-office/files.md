# 員工的上傳區（檔案）

需求（2026/12/24）：使用者要能上傳東西給員工（單一檔案、多個檔案、整個資料夾），放在員工資料夾下的 `upload/`，當作這位員工的工作區域；畫面上要看得到有哪些資料，可以刪除與編輯。取代規格的 C7。

使用者的決定：

| 項目 | 決定 |
| - | - |
| 編輯 | 兩者都要：改名、搬移，**以及**在網頁上直接修改文字檔內容 |
| 範圍 | 只管 `upload/`（瀏覽、下載、刪除、編輯都只限這裡） |
| 上限 | 單次上傳 1 GiB（`office.maxUploadMB`，預設 1024） |

## 設計

| 項目 | 決定 |
| - | - |
| 位置 | `<office.root>/<id>/upload/`。claude 的工作目錄是員工資料夾，所以它直接讀得到 `upload/...`。第一次寫入時才建立（0755）。解僱、重新聘用跟著資料夾一起搬。 |
| 路徑 | API 裡的路徑一律是相對於 `upload/` 的 `/` 分隔路徑，`""` 是 `upload/` 本身。拒絕：開頭 `/`、空的段落（`a//b`）、`.`、`..`、控制字元、單段超過 255 bytes、整體超過 4096 bytes。 |
| 不離開 upload/ | 所有檔案操作都經過 Go 的 `os.Root`（`os.OpenRoot(upload)`）：核心層級保證不會透過 `..` 或符號連結跑到 `upload/` 外面。`upload/` 本身是符號連結時拒絕（Lstat 檢查）。 |
| 符號連結 | 列表顯示為 `link`，可以刪除（刪的是連結本身）、改名；下載、編輯時若指向 `upload/` 外面會失敗。 |
| 上傳 | **一次一個檔案**：`POST .../files/upload?path=<相對路徑>&overwrite=<bool>`，body 就是檔案內容（`application/octet-stream`）。好處：串流寫入、不用解析 multipart、每個檔案都有進度、路徑完整保留（multipart 的 filename 會被 Go 拿掉目錄）。父資料夾自動建立。先寫到同資料夾的暫存檔 `.<名稱>.claufice-upload-<亂數>`，完成後 rename 成正式名稱（覆蓋也是原子的）；失敗時刪掉暫存檔。 |
| 上限 | 每個請求的 body 最多 `maxUploadMB`；`Content-Length` 已經超過就直接 413，不讀 body。前端另外檢查一批的總大小，超過就不送。 |
| 同名 | 上傳前前端先問 `POST .../files/check`（一批路徑），回傳已經存在的、以及無法放的（例如要放檔案的地方已經是資料夾）。有衝突時問使用者「全部覆蓋 / 略過這些 / 取消」。沒帶 `overwrite=true` 時，已存在回 409。 |
| 空資料夾 | 拖曳資料夾時，空的子資料夾用 `POST .../files/folders` 建立。「上傳資料夾」按鈕（`webkitdirectory`）是瀏覽器限制，拿不到空的子資料夾。 |
| 文字編輯 | `GET .../files/text` 只給 ≤ 1 MiB、合法 UTF-8、沒有 NUL 的檔案，否則 415。回傳 `version`（修改時間 ns + 大小）。`PUT .../files/text` 帶 `version` 時，檔案已經被改過（例如 claude 改的）就 409，前端讓使用者選「重新載入」或「仍要儲存」（不帶 version 再送）。`create: true` 是新增檔案，已存在 409。 |
| 下載 | `GET .../files/download?path=`，`Content-Disposition: attachment`、`application/octet-stream`，所以瀏覽器不會把它當網頁打開。前端用 `<a href download>`（同源、帶 cookie）。只能下載檔案，不打包資料夾。 |
| 刪除 | `DELETE .../files?path=`，資料夾連內容一起刪。不能刪 `upload/` 本身。 |
| 改名、搬移 | `PATCH .../files` `{from, to}`。目標已存在 409；把資料夾搬進自己裡面 400。 |
| 員工狀態 | 不限：員工下班時也能管理檔案。只有現任員工有，離職員工沒有。 |
| 並行 | 沒有鎖。claude 可能同時在改同一個檔案；文字編輯靠 `version` 偵測，其他操作以最後一次為準。 |

## API

都在 `/api/employees/{id}/files` 底下，要登入；POST / PUT / PATCH / DELETE 要 CSRF header。

| 方法與路徑 | 做什麼 | 成功 |
| - | - | - |
| `GET /files?path=` | 列出資料夾（`upload/` 不存在時是空的） | 200 `{path, entries: [{name, path, type: file|dir|link, size, modifiedAt}]}`，資料夾在前、依名稱排序 |
| `POST /files/check` `{paths}` | 上傳前檢查衝突 | 200 `{existing: [...], blocked: [...]}` |
| `POST /files/upload?path=&overwrite=` | 上傳一個檔案，body 是內容 | 201 `FileEntry` |
| `POST /files/folders` `{path}` | 建立資料夾（已存在也成功） | 201 `FileEntry` |
| `GET /files/text?path=` | 讀文字檔 | 200 `{path, content, version}` |
| `PUT /files/text` `{path, content, version?, create?}` | 寫文字檔 | 200 `{path, content, version}` |
| `GET /files/download?path=` | 下載 | 200 檔案內容 |
| `PATCH /files` `{from, to}` | 改名或搬移 | 200 `FileEntry` |
| `DELETE /files?path=` | 刪除 | 204 |

錯誤：員工不存在 404、路徑不合法 400、目標不存在 404、已存在 409、太大 413、不是文字檔 415。

## 前端

- 座位頁的分頁變成「Claude」「檔案」「Shell 1」……「＋」。「檔案」分頁第一次打開才讀取。
- 上方是目前資料夾的麵包屑（`upload / a / b`），按鈕：上傳檔案、上傳資料夾、新增資料夾、新增文字檔、重新整理。
- 可以把檔案或資料夾直接拖進列表（拖曳資料夾用 `webkitGetAsEntry` 一層層讀出來）。
- 列表：名稱、大小、修改時間；點資料夾進入，點文字檔開編輯器。每一列有下載、改名或搬移（輸入新路徑）、刪除（要確認）。
- 上傳中顯示整體進度和目前的檔案；一次送一個檔案。
- 編輯器：等寬字型的文字框，Ctrl+S / ⌘S 儲存；有未儲存的修改時關閉要確認；409 時提供「重新載入」「仍要儲存」。
- 所有文字走字典（`files` 命名空間）。

## 安全

- 能登入辦公室本來就能在 host 上做任何事（終端機、shell），上傳區不會擴大權限；限制在 `upload/` 是為了不誤動員工資料夾的其他東西（`CLAUDE.md`、程式碼）。
- 下載一律 attachment + `nosniff`，避免上傳的 HTML 在辦公室的網域上執行。
- 每個請求的大小有上限，避免一次塞滿硬碟；但多次上傳不限總量。
