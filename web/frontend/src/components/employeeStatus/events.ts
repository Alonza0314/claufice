// What the last hook event of an employee means, in words. The raw name is
// kept next to it so it can be looked up in the claude docs.
const eventLabels: Record<string, string> = {
  SessionStart: '剛上線',
  SessionEnd: '結束工作階段',
  UserPromptSubmit: '收到訊息',
  PreToolUse: '使用工具中',
  Notification: '有事找你',
  Stop: '做完了',
  StopFailure: '出錯了',
}

export function describeEvent(event: string): string {
  if (!event) return '還沒有動靜'
  const label = eventLabels[event]
  return label ? `${label}（${event}）` : event
}
