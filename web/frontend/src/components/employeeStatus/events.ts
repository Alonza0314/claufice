// What the last hook event of an employee means, in words. The raw name (and
// its detail: notification type or tool) is kept next to it so it can be
// looked up in the claude docs.
const eventLabels: Record<string, string> = {
  SessionStart: '剛上線',
  SessionEnd: '結束工作階段',
  UserPromptSubmit: '收到指示',
  PreToolUse: '使用工具中',
  PostToolUse: '用完工具',
  PermissionRequest: '等你批准',
  PermissionDecided: '網頁上已回覆批准',
  Notification: '有事找你',
  Stop: '做完了',
  StopFailure: '出錯了',
}

export function describeEvent(event: string, detail = ''): string {
  if (!event) return '還沒有動靜'
  const label = eventLabels[event]
  const raw = detail ? `${event} · ${detail}` : event
  return label ? `${label}（${raw}）` : raw
}
