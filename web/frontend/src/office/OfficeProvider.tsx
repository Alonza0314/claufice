import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api, extractErrorMessage } from '../apiClient'
import type { ActivityEvent, Approval, ApprovalDecisionDecisionEnum, Employee } from '../api'
import { deriveStatus } from '../components/employeeStatus/status'
import { openReconnectingSocket, type SocketState } from '../ws/reconnectingSocket'
import { approvalLine } from '../lib/employeeFormat'
import { OfficeContext, eventLimit, livePollMs, pollMs, type OfficeState } from './officeContext'
import { attentionKey, buildQueue, desktopPermission, isPermissionWait, needsYou, seatPath } from './attention'
import AttentionToasts, { type AttentionToast, type OfficeNotice } from './AttentionToasts'
import { t } from '../i18n'

const baseTitle = 'Claude Office'
const noticeMs = 4000

type Topic = 'employees' | 'approvals' | 'events'

// OfficeProvider is the one office watcher of every signed-in page. It keeps
// three things fresh: the team (GET /api/employees), the pending approvals
// (GET /api/approvals) and the activity log (GET /api/events). The live
// channel (WS /api/live) says which of them changed; while it is up the team
// is still read every 10 s (`running` comes from tmux and has no event),
// while it is down everything is read every 3 s. Everything is read again
// when the window gets focus.
//
// It tells the user when someone newly needs them:
// - an in-app toast with "前往處理", unless they are already looking at that
//   seat;
// - a desktop notification (if allowed in the top bar's bell) when the tab
//   is hidden or they are on another page;
// - the count in the tab title.
// "Newly" means the employee went into waiting / error, the reason changed
// (attentionKey), or a new approval came in. One permission dialog is told
// once: its PermissionRequest, its approval and the permission_prompt
// Notification that follows are the same request. What the first read finds
// is counted, not announced.
export default function OfficeProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [employees, setEmployees] = useState<Employee[] | null>(null)
  const [limits, setLimits] = useState({ maxActive: 0, active: 0 })
  const [approvals, setApprovals] = useState<Approval[]>([])
  const [events, setEvents] = useState<ActivityEvent[]>([])
  const [error, setError] = useState<string | null>(null)
  const [syncedAt, setSyncedAt] = useState<number | null>(null)
  const [live, setLive] = useState<SocketState>('connecting')
  const [toasts, setToasts] = useState<AttentionToast[]>([])
  const [notices, setNotices] = useState<OfficeNotice[]>([])

  // the newest read of the team and the approvals, for announce(); null
  // until the first read of each
  const latest = useRef<{ employees: Employee[] | null, approvals: Approval[] | null }>({ employees: null, approvals: null })
  // employee id -> attentionKey of those who need you, and the pending
  // approval ids; null before the first read of both
  const seen = useRef<Map<string, string> | null>(null)
  const seenApprovals = useRef<Set<string> | null>(null)
  // told about a permission dialog before its approval was read: that
  // approval is the same request, not told again
  const covered = useRef(new Set<string>())
  // employee id -> the desktop notice and what it is about ('employee', or
  // the approval id)
  const desktop = useRef(new Map<string, { notice: Notification, reason: string }>())
  // only the newest read of each kind is applied
  const seq = useRef<Record<Topic, number>>({ employees: 0, approvals: 0, events: 0 })
  const noticeSeq = useRef(0)
  const alive = useRef(true)
  const pathRef = useRef(location.pathname)
  const navigateRef = useRef(navigate)
  useEffect(() => {
    pathRef.current = location.pathname
    navigateRef.current = navigate
  }, [location.pathname, navigate])

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  // looking at that seat now: they see the banner, nothing else to say
  const watching = useCallback((id: string) => (
    document.visibilityState === 'visible' && pathRef.current === seatPath(id)
  ), [])

  const showDesktop = useCallback((toast: AttentionToast) => {
    if (desktopPermission() !== 'granted') return
    if (watching(toast.employeeId)) return
    let title: string
    let body: string
    let path: string
    if (toast.kind === 'approval') {
      // the office page lists it with 允許 / 拒絕
      title = t('notify.desktopTitle', { name: toast.employee?.name ?? toast.approval.employeeName, label: t('status.label.approval') })
      body = toast.approval.summary || approvalLine(toast.approval)
      path = '/'
    } else {
      const status = deriveStatus(toast.employee)
      title = t('notify.desktopTitle', { name: toast.employee.name, label: status.label })
      body = status.detail
      path = seatPath(toast.employeeId)
    }
    try {
      // tag: a newer notice about the same employee replaces the old one
      const notice = new Notification(title, { body, icon: '/favicon.png', tag: toast.employeeId })
      notice.onclick = () => {
        window.focus()
        navigateRef.current(path)
        notice.close()
      }
      desktop.current.set(toast.employeeId, { notice, reason: toast.kind === 'approval' ? toast.key : 'employee' })
    } catch {
      // some browsers (Android) only show them from a service worker
    }
  }, [watching])

  // After any read: who newly needs you (toasts, desktop), and which old
  // notices are answered.
  const announce = useCallback(() => {
    const { employees: list, approvals: pending } = latest.current
    if (!list || !pending) return

    const byId = new Map(list.map((employee) => [employee.id, employee]))
    const current = new Map<string, string>()
    for (const employee of list) {
      if (deriveStatus(employee).attention) current.set(employee.id, attentionKey(employee))
    }
    const approvalIds = new Set(pending.map((approval) => approval.id))
    const approvalFor = new Set(pending.map((approval) => approval.employeeId))

    const previous = seen.current
    const previousApprovals = seenApprovals.current
    seen.current = current
    seenApprovals.current = approvalIds

    // back to work (or gone): their next approval is a new request
    for (const id of covered.current) {
      const employee = byId.get(id)
      if (!employee || !isPermissionWait(employee)) covered.current.delete(id)
    }

    // one per employee, the last reason wins
    const fresh = new Map<string, AttentionToast>()
    if (previous && previousApprovals) {
      for (const employee of list) {
        const key = current.get(employee.id)
        if (!key || previous.get(employee.id) === key) continue
        if (isPermissionWait(employee)) {
          // its approval is here: told as the approval
          if (approvalFor.has(employee.id)) continue
          covered.current.add(employee.id)
        }
        fresh.set(employee.id, { kind: 'employee', employeeId: employee.id, key, employee })
      }
      for (const approval of pending) {
        if (previousApprovals.has(approval.id)) continue
        if (covered.current.delete(approval.employeeId)) continue
        fresh.set(approval.employeeId, {
          kind: 'approval',
          employeeId: approval.employeeId,
          key: approval.id,
          employee: byId.get(approval.employeeId) ?? null,
          approval,
        })
      }
    }

    // answered (or gone): their desktop notice is stale
    for (const [id, entry] of desktop.current) {
      const still = entry.reason === 'employee' ? current.has(id) : approvalIds.has(entry.reason)
      if (!still) {
        entry.notice.close()
        desktop.current.delete(id)
      }
    }

    setToasts((toasts) => {
      // a toast lives while its reason does; a new reason replaces it
      const kept = toasts.filter((toast) => !fresh.has(toast.employeeId) && (
        toast.kind === 'employee' ? current.get(toast.employeeId) === toast.key : approvalIds.has(toast.key)
      ))
      const added = [...fresh.values()].filter((toast) => !watching(toast.employeeId))
      return added.length || kept.length !== toasts.length ? [...kept, ...added] : toasts
    })
    fresh.forEach(showDesktop)
  }, [showDesktop, watching])

  const loadEmployees = useCallback(async (): Promise<Employee[] | null> => {
    const n = ++seq.current.employees
    try {
      const response = await api.listEmployees()
      const list = response.data.employees ?? []
      if (!alive.current || n !== seq.current.employees) return list
      latest.current.employees = list
      setEmployees(list)
      setLimits({ maxActive: response.data.maxActive ?? 0, active: response.data.active ?? 0 })
      setError(null)
      setSyncedAt(Date.now())
      announce()
      return list
    } catch (err: unknown) {
      if (alive.current && n === seq.current.employees) setError(extractErrorMessage(err, t('notify.loadFailed')))
      return null
    }
  }, [announce])

  const loadApprovals = useCallback(async () => {
    const n = ++seq.current.approvals
    try {
      const response = await api.listApprovals()
      if (!alive.current || n !== seq.current.approvals) return
      const list = response.data.approvals ?? []
      latest.current.approvals = list
      setApprovals(list)
      announce()
    } catch {
      // keep the last list; with none yet, go on without approvals so the
      // team's notices still work
      if (alive.current && n === seq.current.approvals && latest.current.approvals === null) {
        latest.current.approvals = []
        announce()
      }
    }
  }, [announce])

  const loadEvents = useCallback(async () => {
    const n = ++seq.current.events
    try {
      const response = await api.listEvents(eventLimit)
      if (!alive.current || n !== seq.current.events) return
      setEvents(response.data.events ?? [])
    } catch {
      // keep the last list; the office still works without it
    }
  }, [])

  const refresh = useCallback(async (): Promise<Employee[] | null> => {
    const [list] = await Promise.all([loadEmployees(), loadApprovals(), loadEvents()])
    return list
  }, [loadEmployees, loadApprovals, loadEvents])

  // the live channel: read again what it says changed
  useEffect(() => {
    const close = openReconnectingSocket({
      path: '/api/live',
      onState: setLive,
      // (re)connected: whatever changed while it was down is read now
      onOpen: () => void refresh(),
      onMessage: (event) => {
        if (typeof event.data !== 'string') return
        let message: { type?: unknown, topics?: unknown }
        try {
          message = JSON.parse(event.data)
        } catch {
          return
        }
        if (message.type !== 'changed' || !Array.isArray(message.topics)) return
        const topics = new Set(message.topics)
        if (topics.has('employees')) void loadEmployees()
        if (topics.has('approvals')) void loadApprovals()
        if (topics.has('events')) void loadEvents()
      },
    })
    return close
  }, [refresh, loadEmployees, loadApprovals, loadEvents])

  // polling: the first read right away, then every few seconds and on focus
  // (timer and event callbacks, so no state is set in the effect body)
  const liveOpen = live === 'open'
  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0)
    const timer = setInterval(() => {
      if (liveOpen) void loadEmployees()
      else void refresh()
    }, liveOpen ? livePollMs : pollMs)
    const onFocus = () => void refresh()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [liveOpen, refresh, loadEmployees])

  const notify = useCallback((message: string, tone: OfficeNotice['tone']) => {
    const id = ++noticeSeq.current
    setNotices((notices) => [...notices, { id, message, tone }])
    setTimeout(() => {
      setNotices((notices) => notices.filter((notice) => notice.id !== id))
    }, noticeMs)
  }, [])

  // settled: off the list now, without waiting for the next read
  const drop = useCallback((approvalId: string) => {
    const list = latest.current.approvals
    if (!list) return
    const left = list.filter((approval) => approval.id !== approvalId)
    latest.current.approvals = left
    setApprovals(left)
    announce()
  }, [announce])

  const decide = useCallback(async (
    approvalId: string,
    decision: ApprovalDecisionDecisionEnum,
    message?: string,
  ): Promise<boolean> => {
    const approval = latest.current.approvals?.find((item) => item.id === approvalId)
    const who = approval ? t('notify.who', { name: approval.employeeName, tool: approval.toolName }) : t('notify.thisAction')
    const reason = decision === 'deny' ? message?.trim() : ''
    try {
      await api.decideApproval(approvalId, reason ? { decision, message: reason } : { decision })
      drop(approvalId)
      notify(decision === 'allow' ? t('notify.allowed', { who }) : t('notify.denied', { who }), 'info')
      void refresh()
      return true
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } }).response?.status
      if (status === 404) {
        // answered in the terminal, expired, or they went off duty
        drop(approvalId)
        notify(extractErrorMessage(err, t('notify.gone')), 'info')
        void refresh()
        return true
      }
      notify(extractErrorMessage(err, t('notify.sendFailed')), 'error')
      return false
    }
  }, [drop, notify, refresh])

  // opening a seat answers its desktop notice
  useEffect(() => {
    for (const [id, entry] of desktop.current) {
      if (location.pathname === seatPath(id)) {
        entry.notice.close()
        desktop.current.delete(id)
      }
    }
  }, [location.pathname])

  // signed out: no stale notices
  useEffect(() => {
    const notices = desktop.current
    return () => {
      notices.forEach((entry) => entry.notice.close())
      notices.clear()
    }
  }, [])

  const attention = useMemo(() => needsYou(employees ?? []), [employees])
  const queue = useMemo(() => buildQueue(attention, approvals, employees ?? []), [attention, approvals, employees])

  useEffect(() => {
    const count = queue.length
    document.title = count > 0 ? `(${count}) ${baseTitle}` : baseTitle
  }, [queue.length])
  useEffect(() => () => {
    document.title = baseTitle
  }, [])

  const value = useMemo<OfficeState>(() => ({
    employees: employees ?? [],
    loading: employees === null,
    error,
    syncedAt,
    refresh,
    attention,
    maxActive: limits.maxActive,
    active: limits.active,
    approvals,
    events,
    queue,
    live,
    decide,
  }), [employees, error, syncedAt, refresh, attention, limits, approvals, events, queue, live, decide])

  const closeToast = useCallback((id: string) => {
    setToasts((toasts) => toasts.filter((toast) => toast.employeeId !== id))
  }, [])

  const openSeat = useCallback((id: string) => {
    setToasts((toasts) => toasts.filter((toast) => toast.employeeId !== id))
    navigate(seatPath(id))
  }, [navigate])

  const closeNotice = useCallback((id: number) => {
    setNotices((notices) => notices.filter((notice) => notice.id !== id))
  }, [])

  // the seat on screen shows its own banner instead
  const shownToasts = toasts.filter((toast) => location.pathname !== seatPath(toast.employeeId))

  return (
    <OfficeContext.Provider value={value}>
      {children}
      <AttentionToasts
        toasts={shownToasts}
        notices={notices}
        onClose={closeToast}
        onOpen={openSeat}
        onCloseNotice={closeNotice}
      />
    </OfficeContext.Provider>
  )
}
