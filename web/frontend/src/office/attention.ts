import type { Approval, Employee } from '../api'
import { deriveStatus } from '../components/employeeStatus/status'
import type { QueueItem } from './officeContext'

// a permission dialog: the PermissionRequest hook, then (about 6 s later,
// if still unanswered) a Notification permission_prompt for the same one
export function isPermissionWait(employee: Employee): boolean {
  return employee.running && (employee.lastEvent === 'PermissionRequest'
    || (employee.lastEvent === 'Notification' && employee.lastEventDetail === 'permission_prompt'))
}

// What makes "needs you" new: the status plus the event behind it. A change
// of any part (another question, the same question asked again later) is a
// new reason to tell the user. The two events of one permission dialog are
// one reason: it ends only when the employee goes back to work.
export function attentionKey(employee: Employee): string {
  const status = deriveStatus(employee)
  if (status.key === 'waiting' && isPermissionWait(employee)) return 'waiting|permission'
  return `${status.key}|${employee.lastEvent}|${employee.lastEventDetail}|${employee.lastEventAt ?? ''}`
}

// since when they have been waiting: the last event, or (first-run trust
// prompt, no event yet) when they were hired
export function waitingSince(employee: Employee): number {
  const value = Date.parse(employee.lastEventAt || employee.createdAt)
  return Number.isNaN(value) ? 0 : value
}

// the employees who need you, longest waiting first
export function needsYou(employees: Employee[]): Employee[] {
  return employees
    .filter((employee) => deriveStatus(employee).attention)
    .sort((a, b) => waitingSince(a) - waitingSince(b))
}

function parseTime(value: string): number {
  const ms = Date.parse(value)
  return Number.isNaN(ms) ? 0 : ms
}

// Everything waiting for you, longest waiting first: each pending approval,
// and each employee who needs you and has no approval pending (theirs is
// shown as the approval).
export function buildQueue(attention: Employee[], approvals: Approval[], employees: Employee[]): QueueItem[] {
  const byId = new Map(employees.map((employee) => [employee.id, employee]))
  const withApproval = new Set(approvals.map((approval) => approval.employeeId))
  const items: QueueItem[] = [
    ...approvals.map((approval): QueueItem => ({
      kind: 'approval',
      id: `approval:${approval.id}`,
      since: parseTime(approval.createdAt),
      approval,
      employee: byId.get(approval.employeeId) ?? null,
    })),
    ...attention
      .filter((employee) => !withApproval.has(employee.id))
      .map((employee): QueueItem => ({
        kind: 'employee',
        id: `employee:${employee.id}`,
        since: waitingSince(employee),
        employee,
      })),
  ]
  return items.sort((a, b) => a.since - b.since)
}

export function seatPath(id: string): string {
  return `/employees/${encodeURIComponent(id)}`
}

// --- desktop notifications (the Notification API) ---

export type DesktopPermission = NotificationPermission | 'unsupported'

// The API is only there in a secure context (https, localhost): a plain
// http://<LAN IP> page has none.
export function desktopPermission(): DesktopPermission {
  if (typeof window === 'undefined' || !('Notification' in window) || !window.isSecureContext) return 'unsupported'
  return Notification.permission
}

const dismissedKey = 'claufice.desktopNotify.dismissed'

// "不用了": don't offer desktop notifications in the bell again
export function desktopOfferDismissed(): boolean {
  try {
    return localStorage.getItem(dismissedKey) === '1'
  } catch {
    return false
  }
}

export function dismissDesktopOffer(): void {
  try {
    localStorage.setItem(dismissedKey, '1')
  } catch {
    // no storage: it is offered again next time
  }
}
