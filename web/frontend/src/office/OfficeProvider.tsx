import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api, extractErrorMessage } from '../apiClient'
import type { Employee } from '../api'
import { deriveStatus } from '../components/employeeStatus/status'
import { OfficeContext, refreshMs, type OfficeState } from './officeContext'
import { attentionKey, desktopPermission, needsYou, seatPath } from './attention'
import AttentionToasts, { type AttentionToast } from './AttentionToasts'

const baseTitle = 'Claude Office'

// OfficeProvider is the one office watcher of every signed-in page: it reads
// the team every 3 s (and right away when the window gets focus again),
// and tells the user when someone newly needs them:
// - an in-app toast with "前往處理", unless they are already looking at that
//   seat;
// - a desktop notification (if allowed in the top bar's bell) when the tab
//   is hidden or they are on another page;
// - the count in the tab title.
// "Newly" means the employee went into waiting / error, or the reason
// changed (attentionKey). What the first read finds is counted, not
// announced.
export default function OfficeProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [employees, setEmployees] = useState<Employee[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [syncedAt, setSyncedAt] = useState<number | null>(null)
  const [toasts, setToasts] = useState<AttentionToast[]>([])

  // employee id -> attentionKey of those who need you; null before the first read
  const seen = useRef<Map<string, string> | null>(null)
  const desktop = useRef(new Map<string, Notification>())
  const alive = useRef(true)
  const pathRef = useRef(location.pathname)
  const navigateRef = useRef(navigate)
  useEffect(() => {
    pathRef.current = location.pathname
    navigateRef.current = navigate
  }, [location.pathname, navigate])

  // looking at that seat now: they see the banner, nothing else to say
  const watching = useCallback((id: string) => (
    document.visibilityState === 'visible' && pathRef.current === seatPath(id)
  ), [])

  const showDesktop = useCallback((employee: Employee) => {
    if (desktopPermission() !== 'granted') return
    if (document.visibilityState === 'visible' && pathRef.current === seatPath(employee.id)) return
    const status = deriveStatus(employee)
    try {
      // tag: a newer notice about the same employee replaces the old one
      const notice = new Notification(`${employee.name}：${status.label}`, {
        body: status.detail,
        icon: '/favicon.png',
        tag: employee.id,
      })
      notice.onclick = () => {
        window.focus()
        navigateRef.current(seatPath(employee.id))
        notice.close()
      }
      desktop.current.set(employee.id, notice)
    } catch {
      // some browsers (Android) only show them from a service worker
    }
  }, [])

  const refresh = useCallback(async (): Promise<Employee[] | null> => {
    try {
      const response = await api.listEmployees()
      const list = response.data.employees ?? []
      if (!alive.current) return list

      const previous = seen.current
      const current = new Map<string, string>()
      const fresh: Employee[] = []
      for (const employee of list) {
        if (!deriveStatus(employee).attention) continue
        const key = attentionKey(employee)
        current.set(employee.id, key)
        if (previous && previous.get(employee.id) !== key) fresh.push(employee)
      }
      seen.current = current

      // answered (or gone): their desktop notice is stale
      for (const [id, notice] of desktop.current) {
        if (!current.has(id)) {
          notice.close()
          desktop.current.delete(id)
        }
      }

      setEmployees(list)
      setError(null)
      setSyncedAt(Date.now())
      setToasts((toasts) => {
        // a toast lives while its reason does; a new reason replaces it
        const kept = toasts.filter((toast) => current.get(toast.employee.id) === toast.key
          && !fresh.some((employee) => employee.id === toast.employee.id))
        const added = fresh
          .filter((employee) => !watching(employee.id))
          .map((employee) => ({ key: current.get(employee.id) ?? '', employee }))
        return added.length || kept.length !== toasts.length ? [...kept, ...added] : toasts
      })
      fresh.forEach(showDesktop)
      return list
    } catch (err: unknown) {
      if (alive.current) setError(extractErrorMessage(err, '讀不到員工名單'))
      return null
    }
  }, [showDesktop, watching])

  useEffect(() => {
    alive.current = true
    // the first read right away, then every few seconds and on focus (timer
    // and event callbacks, so no state is set in the effect body itself)
    const first = setTimeout(() => void refresh(), 0)
    const timer = setInterval(() => void refresh(), refreshMs)
    const onFocus = () => void refresh()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive.current = false
      clearTimeout(first)
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  // opening a seat answers its desktop notice
  useEffect(() => {
    for (const [id, notice] of desktop.current) {
      if (location.pathname === seatPath(id)) {
        notice.close()
        desktop.current.delete(id)
      }
    }
  }, [location.pathname])

  // signed out: no stale notices
  useEffect(() => {
    const notices = desktop.current
    return () => {
      notices.forEach((notice) => notice.close())
      notices.clear()
    }
  }, [])

  const attention = useMemo(() => needsYou(employees ?? []), [employees])

  useEffect(() => {
    const count = attention.length
    document.title = count > 0 ? `(${count}) ${baseTitle}` : baseTitle
  }, [attention.length])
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
  }), [employees, error, syncedAt, refresh, attention])

  const closeToast = useCallback((id: string) => {
    setToasts((toasts) => toasts.filter((toast) => toast.employee.id !== id))
  }, [])

  const openSeat = useCallback((id: string) => {
    setToasts((toasts) => toasts.filter((toast) => toast.employee.id !== id))
    navigate(seatPath(id))
  }, [navigate])

  // the seat on screen shows its own banner instead
  const shownToasts = toasts.filter((toast) => location.pathname !== seatPath(toast.employee.id))

  return (
    <OfficeContext.Provider value={value}>
      {children}
      <AttentionToasts toasts={shownToasts} onClose={closeToast} onOpen={openSeat} />
    </OfficeContext.Provider>
  )
}
