// namespace "former": every key starts with "former."
// The former employees page and the permanent delete dialog.
const former = {
  'former.title': '離職員工',
  'former.meta': '解僱的員工資料夾都在 {path}，重新聘用會帶著原本的資料夾和對話回來',
  'former.loading': '載入中',
  'former.loadFailed': '讀不到離職員工名單',
  'former.empty.title': '還沒有離職員工',
  'former.empty.text': '大家都還在崗位上。解僱的員工會出現在這裡，資料夾和對話都會保留，隨時可以請回來。',
  'former.empty.back': '← 回到辦公室',

  'former.dismissedAt': '解僱日',
  'former.createdAt': '入職日',
  'former.size': '大小',
  'former.session': 'Session',
  'former.rehire': '重新聘用',
  'former.rehiring': '聘用中…',
  'former.delete': '永久刪除',
  'former.taken': '已經有同名的員工或資料夾 {path}',

  'former.rehired': '歡迎回來，{name}！資料夾回到 ~/office/{folder}',
  'former.rehiredStartFailed': '已重新聘用 {name}，但上班失敗：{message}',
  'former.rehireFailed': '重新聘用失敗',
  'former.deleted': '已永久刪除 {name} 的資料夾',
  'former.deletedWithTranscripts': '已永久刪除 {name} 的資料夾和對話紀錄',
  'former.deleteFailed': '刪除失敗',

  // delete dialog
  'former.purge.title': '永久刪除 {name}？',
  'former.purge.text': '這會刪掉他的資料夾和裡面所有檔案，',
  'former.purge.irreversible': '無法復原',
  'former.purge.textAfter': '，之後也不能再重新聘用。',
  'former.purge.confirmLabel': '輸入資料夾名稱 {folder} 確認',
  'former.purge.transcripts': '同時刪除 claude 的對話紀錄（{path}）',
  'former.purge.transcriptsHint': '不勾的話，對話紀錄會留在 claude 自己的資料夾裡。',
  'former.purge.deleting': '刪除中…',
} as const

export default former
