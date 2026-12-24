// namespace "files": every key starts with "files."
// The seat's 「檔案」 tab: the employee's upload/ folder (list, upload,
// new folder / text file, rename or move, delete, the text editor).
// {path} is a path under upload/; "_one" keys are used when count is 1.
const files = {
  // panel
  'files.breadcrumb': '目前的資料夾',
  'files.toolbar': '檔案動作',
  'files.count': '{count} 個項目',
  'files.count_one': '{count} 個項目',
  'files.limit': '單次上限 {limit}',
  'files.loadFailed': '讀不到檔案列表',
  'files.backToRoot': '回到 upload/',
  'files.working': '處理中…',
  'files.up': '上一層',
  'files.emptyFolder': '這個資料夾是空的',
  'files.openFolder': '打開資料夾 {name}',
  'files.openFile': '用編輯器打開 {name}',
  'files.type.link': '連結',

  // empty upload area
  'files.empty.title': '還沒有檔案',
  'files.empty.drop': '把檔案或整個資料夾拖到這裡，或用上方的「上傳檔案」「上傳資料夾」。',
  'files.empty.text': '檔案會放在員工資料夾的 {path} 底下，員工直接讀得到。上傳後告訴他要看哪個檔案就好：',
  'files.empty.example': '看一下 upload/報告.pdf，幫我整理重點',

  // columns
  'files.column.name': '名稱',
  'files.column.size': '大小',
  'files.column.modified': '修改時間',
  'files.column.actions': '動作',

  // actions
  'files.action.uploadFiles': '上傳檔案',
  'files.action.uploadFolder': '上傳資料夾',
  'files.action.newFolder': '新增資料夾',
  'files.action.newFile': '新增文字檔',
  'files.action.refresh': '重新整理',
  'files.action.download': '下載',
  'files.action.downloadName': '下載 {name}',
  'files.action.move': '改名或搬移',
  'files.action.moveName': '改名或搬移 {name}',
  'files.action.delete': '刪除',
  'files.action.deleteName': '刪除 {name}',

  // names typed in the dialogs
  'files.name.empty': '請輸入名稱',
  'files.name.slash': '名稱不能包含「/」',
  'files.name.invalid': '名稱不正確：不能是空的段落、「.」或「..」',
  'files.name.exists': '這個資料夾裡已經有同名的項目',

  // drag and drop
  'files.drop.title': '放開就上傳到',
  'files.drop.busy': '正在上傳，請等這一批完成',

  // upload
  'files.upload.nothing': '沒有可以上傳的檔案',
  'files.upload.unreadable': '有 {count} 個項目讀不到，沒有上傳',
  'files.upload.unreadable_one': '有 {count} 個項目讀不到，沒有上傳',
  'files.upload.overLimit': '這一批共 {size}，超過單次上傳上限 {limit}',
  'files.upload.checkFailed': '上傳前的檢查失敗',
  'files.upload.gathering': '正在讀取拖進來的資料夾…',
  'files.upload.progress': '上傳中 {done} / {total}',
  'files.upload.progressLabel': '上傳進度',
  'files.upload.cancel': '取消上傳',
  'files.upload.done': '已上傳 {count} 個檔案',
  'files.upload.done_one': '已上傳 {count} 個檔案',
  'files.upload.doneSkipped': '已上傳 {count} 個檔案，略過 {skipped} 個',
  'files.upload.doneSkipped_one': '已上傳 {count} 個檔案，略過 {skipped} 個',
  'files.upload.allSkipped': '略過了 {count} 個檔案，沒有上傳任何東西',
  'files.upload.allSkipped_one': '略過了 {count} 個檔案，沒有上傳任何東西',
  'files.upload.cancelled': '已取消上傳（取消前已上傳 {count} 個檔案）',
  'files.upload.cancelled_one': '已取消上傳（取消前已上傳 {count} 個檔案）',
  'files.upload.failed': '{count} 個項目上傳失敗，例如 {path}：{message}',
  'files.upload.failed_one': '{path} 上傳失敗：{message}',
  'files.upload.fileFailed': '上傳失敗',
  'files.upload.folderFailed': '無法建立資料夾',

  // same names before an upload
  'files.conflict.title': '有些檔案已經存在',
  'files.conflict.blockedTitle': '有些檔案放不進去',
  'files.conflict.existing': '已經存在（{count} 個）',
  'files.conflict.existing_one': '已經存在（{count} 個）',
  'files.conflict.existingList': '已經存在的檔案',
  'files.conflict.blocked': '無法上傳（{count} 個）',
  'files.conflict.blocked_one': '無法上傳（{count} 個）',
  'files.conflict.blockedList': '無法上傳的檔案',
  'files.conflict.blockedNote': '那裡已經是資料夾，或上層是一個檔案。這些一律略過。',
  'files.conflict.others': '另外 {count} 個新檔案會照常上傳。',
  'files.conflict.others_one': '另外 {count} 個新檔案會照常上傳。',
  'files.conflict.othersOnly': '其餘 {count} 個檔案可以上傳。',
  'files.conflict.othersOnly_one': '其餘 {count} 個檔案可以上傳。',
  'files.conflict.overwrite': '全部覆蓋',
  'files.conflict.skip': '略過這些',
  'files.conflict.continue': '上傳其餘的',

  // new folder
  'files.folder.title': '新增資料夾',
  'files.folder.label': '資料夾名稱',
  'files.folder.placeholder': '例如 data',
  'files.folder.submit': '建立',
  'files.folder.created': '已建立資料夾 upload/{path}',
  'files.folder.failed': '建立資料夾失敗',

  // new text file
  'files.newFile.title': '新增文字檔',
  'files.newFile.label': '檔案名稱',
  'files.newFile.placeholder': '例如 notes.md',
  'files.newFile.submit': '開始編輯',

  // rename or move
  'files.move.title': '改名或搬移 {name}',
  'files.move.label': '新的路徑（從 upload/ 算起）',
  'files.move.hint': '改最後一段是改名；改前面的資料夾是搬移，沒有的資料夾會自動建立。',
  'files.move.submit': '確定',
  'files.move.done': '已把 upload/{from} 移到 upload/{to}',
  'files.move.failed': '改名或搬移失敗',

  // delete
  'files.delete.title': '刪除這個檔案？',
  'files.delete.titleFolder': '刪除這個資料夾？',
  'files.delete.warning': '刪除後無法復原。',
  'files.delete.warningFolder': '資料夾裡的所有檔案和子資料夾會一起刪除，無法復原。',
  'files.delete.confirm': '確認刪除',
  'files.delete.keep': '先不要',
  'files.delete.done': '已刪除 upload/{path}',
  'files.delete.failed': '刪除失敗',

  // text editor
  'files.editor.label': '{name} 的內容',
  'files.editor.loading': '讀取檔案中…',
  'files.editor.loadFailed': '讀不到這個檔案',
  'files.editor.notText': '這個檔案不能在網頁上編輯',
  'files.editor.downloadInstead': '下載這個檔案',
  'files.editor.keys': 'Ctrl+S / ⌘S 儲存 · Tab 輸入定位字元（Shift+Tab 移到上一個欄位）· Esc 關閉',
  'files.editor.tooLarge': '內容超過 1 MiB，無法儲存',
  'files.editor.lines': '{count} 行',
  'files.editor.lines_one': '{count} 行',
  'files.editor.state.saved': '已儲存',
  'files.editor.state.dirty': '有未儲存的修改',
  'files.editor.state.new': '新檔案，還沒儲存',
  'files.editor.state.saving': '儲存中…',
  'files.editor.saving': '儲存中…',
  'files.editor.saved': '已儲存 upload/{path}',
  'files.editor.created': '已建立 upload/{path}',
  'files.editor.saveFailed': '儲存失敗',
  'files.editor.conflict': '這個檔案在你打開之後被改過了（可能是員工改的）。',
  'files.editor.reload': '重新載入',
  'files.editor.saveAnyway': '仍要儲存',
  'files.editor.reloadTitle': '放棄你的修改並重新載入？',
  'files.editor.reloadText': '會讀取檔案目前的內容，你在這裡的修改會不見。',
  'files.editor.discardTitle': '放棄未儲存的修改？',
  'files.editor.discardText': '{name} 有還沒儲存的修改，關閉後就不見了。',
  'files.editor.discard': '放棄修改',
  'files.editor.keepEditing': '繼續編輯',
} as const

export default files
