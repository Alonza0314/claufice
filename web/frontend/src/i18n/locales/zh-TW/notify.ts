// namespace "notify": every key starts with "notify."
// What the office watcher (src/office/) tells you: in-app toasts and
// notices, desktop notifications, the start limit.
const notify = {
  'notify.desktopTitle': '{name}：{label}',
  'notify.go': '前往處理',
  'notify.later': '先不管 {name}',
  'notify.loadFailed': '讀不到員工名單',
  'notify.thisAction': '這個動作',
  'notify.who': '{name} 使用 {tool}',
  'notify.allowed': '已允許 {who}',
  'notify.denied': '已拒絕 {who}',
  'notify.gone': '這個批准已經處理或過期了',
  'notify.sendFailed': '送出失敗，請再試一次或在終端機回答',
  'notify.startLimit': '同時上班的人數已達上限（{n} 人），先讓其他人下班',
} as const

export default notify
