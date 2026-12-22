import type { Employee } from '../api'
import { deriveStatus } from '../components/employeeStatus/status'

// What makes "needs you" new: the status plus the event behind it. A change
// of any part (another question, the same question asked again later) is a
// new reason to tell the user.
export function attentionKey(employee: Employee): string {
  const status = deriveStatus(employee)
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
