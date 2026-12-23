// namespace "approval": every key starts with "approval."
// The approval card (components/approval) and the one-line request
// (approvalLine in lib/employeeFormat.ts).
const approval = {
  'approval.aTool': '工具',
  'approval.wants': '要使用 {tool}',
  'approval.wantsFor': '要使用 {tool}：{summary}',
  // the sentence around the tool's name: {before}<code>tool</code>{after}
  'approval.wantsBefore': '要使用 ',
  'approval.wantsAfter': '',
  'approval.cardLabel': '{name} 等你批准：要使用 {tool}',
  'approval.until': '{time} 後只能在終端機回答',
  'approval.expired': '已逾時',
  'approval.remaining': '{time}後改回終端機',
  'approval.noSummary': '沒有摘要，展開看完整內容',
  'approval.fullInput': '完整內容',
  'approval.expiredHint': '網頁上已經不能回答了，請到他的終端機回答。',
  'approval.reason': '拒絕原因',
  'approval.reasonOptional': '選填，claude 會讀到',
  'approval.reasonPlaceholder': '例如：先不要動 main 分支，改用新的分支',
  'approval.sending': '送出中…',
  'approval.confirmDeny': '確認拒絕',
  'approval.allow': '允許',
  'approval.deny': '拒絕',
  'approval.allowLabel': '允許 {name} 使用 {tool}',
  'approval.denyLabel': '拒絕 {name} 使用 {tool}',
} as const

export default approval
