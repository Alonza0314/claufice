import type zh from '../zh-TW/activity'
import type { Dictionary } from '../../types'

const activity: Dictionary<typeof zh> = {
  'activity.hired': '{name} joined',
  'activity.started': '{name} started work',
  'activity.resumed': '{name} is back at work after a reboot',
  'activity.stopped': '{name} went off duty',
  'activity.stoppedFull': '{name} didn\'t start: too many at work',
  'activity.exited': '{name}\'s claude exited on its own',
  'activity.exitedWhy': '{name}\'s claude exited on its own ({detail})',
  'activity.finished': '{name} finished a task',
  'activity.failed': '{name}\'s task failed',
  'activity.approvalRequested': '{name} wants to use a tool',
  'activity.approvalRequestedTool': '{name} wants to use {detail}',
  'activity.approved': 'You approved {name}\'s request',
  'activity.approvedTool': 'You allowed {name} to use {detail}',
  'activity.denied': 'You denied {name}\'s request',
  'activity.deniedTool': 'You denied {name} the use of {detail}',
  'activity.dismissed': '{name} was dismissed',
  'activity.rehired': '{name} was rehired',
  'activity.deleted': '{name}\'s folder was deleted for good',
  'activity.other': '{name}: {kind}',
  'activity.otherDetail': '{name}: {kind} ({detail})',
}

export default activity
