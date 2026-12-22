import type { Employee } from '../../api'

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

function make(key: StatusKey, label: string, detail: string): EmployeeStatusInfo {
  return { key, label, detail, attention: key === 'waiting' || key === 'error' }
}

export function deriveStatus(employee: StatusFields): EmployeeStatusInfo {
  const { running, lastEvent } = employee
  const detail = employee.lastEventDetail ?? ''
  const message = employee.lastEventMessage ?? ''
  const unseen = employee.unseen ?? false
  if (!running) {
    // should be at work but the session is gone: claude ended on its own
    if (employee.onDuty) return make('error', '意外結束', 'claude 沒有正常下班，按「重新上班」接續')
    return make('offline', '下班', '座位空著')
  }

  switch (lastEvent) {
    case '':
      // running but no hook yet: claude is asking whether to trust the
      // folder (answered in the terminal)
      return make('waiting', '等你確認', '第一次上班，請在終端機確認是否信任這個資料夾')
    case 'Notification':
      switch (detail) {
        case 'permission_prompt':
          return make('waiting', '等你批准', message || '需要你批准一個動作')
        case 'elicitation_dialog':
          return make('waiting', '等你回答', message || '有問題要你回答')
        case 'idle_prompt':
          if (unseen) return make('review', '待查看', '做完了，你還沒看過結果')
          return make('idle', '等你下一步', message || '做完了，等你交代下一件事')
        default:
          return make('waiting', '有事找你', message || '有事要你處理')
      }
    case 'PermissionRequest':
      // answered on the web (快速批准) or in the terminal, whichever first
      return make('waiting', '等你批准', `要使用 ${detail || '工具'}${message ? `：${message}` : ''}`)
    case 'PermissionDecided':
      return make('working', '工作中', detail === 'deny' ? '已拒絕，等 claude 回應' : '已批准，繼續工作')
    case 'PreToolUse':
      if (detail === 'AskUserQuestion') return make('waiting', '有問題問你', '在終端機選一個答案')
      return make('working', '工作中', detail ? `正在使用 ${detail}` : '正在使用工具')
    case 'PostToolUse':
      return make('working', '工作中', detail ? `剛用完 ${detail}` : '正在工作')
    case 'UserPromptSubmit':
      return make('working', '工作中', '正在處理你的指示')
    case 'StopFailure':
      return make('error', '出錯', '上一個工作失敗了')
    case 'Stop':
      if (unseen) return make('review', '待查看', '做完了，你還沒看過結果')
      return make('idle', '做完了', '等你下一步')
    default:
      return make('idle', '待命', '已就緒')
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
