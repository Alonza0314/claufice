// namespace "activity": every key starts with "activity."
// One activity event as a sentence for 「剛剛發生」 (lib/activity.ts).
const activity = {
  'activity.hired': '{name} 入職了',
  'activity.started': '{name} 開始上班',
  'activity.resumed': '{name} 開機後回來上班',
  'activity.stopped': '{name} 下班了',
  'activity.stoppedFull': '{name} 沒有上班：同時上班的人數已滿',
  'activity.exited': '{name} 的 claude 自己結束了',
  'activity.exitedWhy': '{name} 的 claude 自己結束了（{detail}）',
  'activity.finished': '{name} 做完了一件工作',
  'activity.failed': '{name} 的工作出錯了',
  'activity.approvalRequested': '{name} 想要使用工具',
  'activity.approvalRequestedTool': '{name} 想要使用 {detail}',
  'activity.approved': '你允許了 {name} 的請求',
  'activity.approvedTool': '你允許了 {name} 使用 {detail}',
  'activity.denied': '你拒絕了 {name} 的請求',
  'activity.deniedTool': '你拒絕了 {name} 使用 {detail}',
  'activity.dismissed': '{name} 被解僱了',
  'activity.rehired': '{name} 重新聘用回來了',
  'activity.deleted': '{name} 的資料夾已永久刪除',
  'activity.other': '{name}：{kind}',
  'activity.otherDetail': '{name}：{kind}（{detail}）',
} as const

export default activity
