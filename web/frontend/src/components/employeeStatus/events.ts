import { t, type MessageKey } from '../../i18n'

// What the last hook event of an employee means, in words. The raw name (and
// its detail: notification type or tool) is kept next to it so it can be
// looked up in the claude docs.
const knownEvents = new Set([
  'SessionStart', 'SessionEnd', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse',
  'PermissionRequest', 'PermissionDecided', 'Notification', 'Stop', 'StopFailure',
])

export function describeEvent(event: string, detail = ''): string {
  if (!event) return t('status.event.none')
  const raw = detail ? `${event} · ${detail}` : event
  if (!knownEvents.has(event)) return raw
  return t('status.event.withRaw', { label: t(`status.event.${event}` as MessageKey), raw })
}
