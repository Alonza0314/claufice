import { createContext, useContext } from 'react'
import type { ActivityEvent, Approval, ApprovalDecisionDecisionEnum, Employee } from '../api'
import type { SocketState } from '../ws/reconnectingSocket'
import { t } from '../i18n'

// how often the office watcher reads the team: often while the live channel
// (/api/live) is down, rarely while it is up (it says when anything changes;
// only `running`, asked from tmux, has no event)
export const pollMs = 3000
export const livePollMs = 10_000

// how many activity events the office shows
export const eventLimit = 30

// One thing waiting for you: a pending approval (answerable from the web),
// or an employee who needs you some other way (trust prompt, a question,
// an error, a permission dialog without a web approval).
export type QueueItem =
  | { kind: 'approval', id: string, since: number, approval: Approval, employee: Employee | null }
  | { kind: 'employee', id: string, since: number, employee: Employee }

export interface OfficeState {
  // the last list read (empty until the first read)
  employees: Employee[]
  // the first read has not answered yet
  loading: boolean
  // why the last read failed; null when it worked
  error: string | null
  // when the list was last read (ms), also "now" for relative times
  syncedAt: number | null
  // read everything again now; resolves with the employees (null on failure)
  refresh: () => Promise<Employee[] | null>
  // the employees who need you, longest waiting first
  attention: Employee[]
  // office.maxActive (0 = no limit) and how many sessions run now
  maxActive: number
  active: number
  // pending approvals, oldest first
  approvals: Approval[]
  // recent activity, newest first
  events: ActivityEvent[]
  // everything waiting for you, longest waiting first
  queue: QueueItem[]
  // the live channel's state
  live: SocketState
  // answer an approval; resolves true when it is settled (answered now, or
  // already gone: answered in the terminal, expired), false when it failed
  // and can be tried again
  decide: (approvalId: string, decision: ApprovalDecisionDecisionEnum, message?: string) => Promise<boolean>
}

const empty: OfficeState = {
  employees: [],
  loading: true,
  error: null,
  syncedAt: null,
  refresh: async () => null,
  attention: [],
  maxActive: 0,
  active: 0,
  approvals: [],
  events: [],
  queue: [],
  live: 'connecting',
  decide: async () => false,
}

export const OfficeContext = createContext<OfficeState>(empty)

// The shared office watcher (OfficeProvider): every signed-in page reads the
// team from here instead of polling on its own.
export function useOffice(): OfficeState {
  return useContext(OfficeContext)
}

// Why nobody more can start right now ('' when they can): office.maxActive
// is reached. `self` running already doesn't count (restart is not limited).
export function startLimitReason(maxActive: number, active: number, selfRunning = false): string {
  if (maxActive <= 0 || selfRunning || active < maxActive) return ''
  return t('notify.startLimit', { n: maxActive })
}
