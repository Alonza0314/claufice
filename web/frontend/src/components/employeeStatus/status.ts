import type { Employee } from '../../api'
import { t, type MessageKey } from '../../i18n'

// The six statuses an employee shows, derived from whether their tmux
// session runs (and whether they should be at work: onDuty) and the last claude hook event the backend stored (with its
// detail: the notification_type of a Notification, the tool of a
// PreToolUse / PostToolUse / PermissionRequest, allow or deny of a
// PermissionDecided; and the Notification's message or the request's
// summary), plus `unseen`: finished while nobody had the terminal open.

export type StatusKey = 'working' | 'waiting' | 'error' | 'review' | 'idle' | 'offline'

export interface EmployeeStatusInfo {
  key: StatusKey
  // always shown: the status is never told by color alone
  label: string
  // a short line about what is going on, for cards and headers
  detail: string
  // the employee needs you: waiting for an answer, or failed. 待查看
  // (review) is not: it can wait until you look
  attention: boolean
}

export type StatusFields = Pick<Employee, 'running' | 'onDuty' | 'lastEvent' | 'lastEventDetail' | 'lastEventMessage'>
  & Partial<Pick<Employee, 'unseen'>>

type Label = 'crashed' | 'offline' | 'confirmTrust' | 'approval' | 'answer' | 'review' | 'nextStep'
  | 'needsYou' | 'working' | 'question' | 'error' | 'done' | 'ready'

// label and detail are translated now (at call time), not at module load
function make(key: StatusKey, label: Label, detail: string): EmployeeStatusInfo {
  return { key, label: t(`status.label.${label}`), detail, attention: key === 'waiting' || key === 'error' }
}

const d = (name: string, params?: Record<string, string>) => t(`status.detail.${name}` as MessageKey, params)

export function deriveStatus(employee: StatusFields): EmployeeStatusInfo {
  const { running, lastEvent } = employee
  const detail = employee.lastEventDetail ?? ''
  const message = employee.lastEventMessage ?? ''
  const unseen = employee.unseen ?? false
  if (!running) {
    // should be at work but the session is gone: claude ended on its own
    if (employee.onDuty) return make('error', 'crashed', d('crashed'))
    return make('offline', 'offline', d('offline'))
  }

  switch (lastEvent) {
    case '':
      // running but no hook yet: claude is asking whether to trust the
      // folder (answered in the terminal)
      return make('waiting', 'confirmTrust', d('confirmTrust'))
    case 'Notification':
      // the message is claude's own (English) text: shown as it is
      switch (detail) {
        case 'permission_prompt':
          return make('waiting', 'approval', message || d('approval'))
        case 'elicitation_dialog':
          return make('waiting', 'answer', message || d('answer'))
        case 'idle_prompt':
          if (unseen) return make('review', 'review', d('review'))
          return make('idle', 'nextStep', message || d('nextStep'))
        default:
          return make('waiting', 'needsYou', message || d('needsYou'))
      }
    case 'PermissionRequest': {
      // answered on the web (快速批准) or in the terminal, whichever first
      const tool = detail || d('aTool')
      return make('waiting', 'approval', message ? d('wantsToolFor', { tool, message }) : d('wantsTool', { tool }))
    }
    case 'PermissionDecided':
      return make('working', 'working', detail === 'deny' ? d('denied') : d('allowed'))
    case 'PreToolUse':
      if (detail === 'AskUserQuestion') return make('waiting', 'question', d('pickAnswer'))
      return make('working', 'working', detail ? d('usingTool', { tool: detail }) : d('usingATool'))
    case 'PostToolUse':
      return make('working', 'working', detail ? d('usedTool', { tool: detail }) : d('working'))
    case 'UserPromptSubmit':
      return make('working', 'working', d('prompt'))
    case 'StopFailure':
      return make('error', 'error', d('failed'))
    case 'Stop':
      if (unseen) return make('review', 'review', d('review'))
      return make('idle', 'done', d('waitingNext'))
    default:
      return make('idle', 'ready', d('ready'))
  }
}

// What the arrow keys / Enter answer in the terminal: claude's own pickers
// (trust, permission, AskUserQuestion, elicitation). A PermissionRequest is
// both: the dialog is in the terminal while the web can answer it too.
export function isTerminalPrompt(employee: StatusFields): boolean {
  if (!employee.running) return false
  if (employee.lastEvent === '' || employee.lastEvent === 'PermissionRequest') return true
  if (employee.lastEvent === 'Notification') {
    return employee.lastEventDetail === 'permission_prompt' || employee.lastEventDetail === 'elicitation_dialog'
  }
  return employee.lastEvent === 'PreToolUse' && employee.lastEventDetail === 'AskUserQuestion'
}

// CSS custom property value of each status color (index.css)
export const statusColorVar: Record<StatusKey, string> = {
  working: 'var(--color-status-working)',
  waiting: 'var(--color-status-waiting)',
  error: 'var(--color-status-error)',
  review: 'var(--color-primary-dark)',
  idle: 'var(--color-status-idle)',
  offline: 'var(--color-status-offline)',
}
