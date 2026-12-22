import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import TopBar from '../../components/topbar/TopBar'
import Button from '../../components/button/button'
import Avatar from '../../components/avatar/Avatar'
import { StatusPill } from '../../components/employeeStatus/EmployeeStatus'
import { deriveStatus } from '../../components/employeeStatus/status'
import NotificationContainer from '../../components/notifications/NotificationContainer'
import { useNotifications } from '../../hooks/useNotifications'
import { routeNotice, useRouteNotice } from '../../hooks/useRouteNotice'
import { api, extractErrorMessage } from '../../apiClient'
import type { Employee } from '../../api'
import { startLimitReason, useOffice } from '../../office/officeContext'
import { attentionKey } from '../../office/attention'
import TerminalPanel from './TerminalPanel'
import AttentionBanner from './AttentionBanner'
import Roster from './Roster'
import InfoPanel, { type ConnectionState } from './InfoPanel'
import ManagePanel, { type SeatAction } from './ManagePanel'
import DismissDialog from './DismissDialog'
import ProfileDialog from './ProfileDialog'
import styles from './employee-page.module.css'

export default function EmployeePage() {
  const { id = '' } = useParams()
  // a fresh seat (state, socket, terminal) for every employee
  return <EmployeeSeat key={id} id={id} />
}

function EmployeeSeat({ id }: { id: string }) {
  const navigate = useNavigate()
  const { errors, successes, addError, addSuccess, removeNotification } = useNotifications()
  // e.g. "已重新聘用" from the former employees page
  useRouteNotice(addSuccess, addError)
  // the shared office watcher keeps every employee fresh (live channel + polling)
  const { employees, refresh, approvals: allApprovals, maxActive, active } = useOffice()
  const listed = employees.find((person) => person.id === id) ?? null
  // read once on its own: tells a missing seat (404) apart, and shows the
  // employee before the watcher's next read
  const [fetched, setFetched] = useState<Employee | null>(null)
  const [notFound, setNotFound] = useState(false)
  // the one management request running now (start, stop, ...)
  const [busy, setBusy] = useState<SeatAction | null>(null)
  const [dismissOpen, setDismissOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  // bumped on every start, so the terminal attaches to the new session
  const [starts, setStarts] = useState(0)
  const [terminalConnection, setTerminalConnection] = useState<ConnectionState>('connecting')

  useEffect(() => {
    let cancelled = false
    api.getEmployee(id)
      .then((response) => {
        if (!cancelled) setFetched(response.data)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        const status = (error as { response?: { status?: number } }).response?.status
        if (status === 404) {
          setNotFound(true)
        } else {
          addError(extractErrorMessage(error, '讀不到員工資料'))
        }
      })
    return () => {
      cancelled = true
    }
  }, [id, addError])

  const employee = listed ?? fetched
  const missing = notFound && !listed

  const handleEnded = useCallback(() => {
    void refresh()
  }, [refresh])

  async function handleStart() {
    if (busy) return
    setBusy('start')
    try {
      const response = await api.startEmployee(id)
      setFetched(response.data)
      await refresh()
      setStarts((count) => count + 1)
      addSuccess('開始上班了')
    } catch (error: unknown) {
      addError(extractErrorMessage(error, '上班失敗'))
      await refresh()
    } finally {
      setBusy(null)
    }
  }

  async function handleInterrupt() {
    if (busy) return
    setBusy('interrupt')
    try {
      await api.interruptEmployee(id)
      addSuccess('已送出 Esc，他會停下目前的工作')
    } catch (error: unknown) {
      addError(extractErrorMessage(error, '中斷失敗'))
    } finally {
      await refresh()
      setBusy(null)
    }
  }

  // stop, then start again on the same conversation; the terminal attaches
  // to the new session (starts, same as the start button)
  async function handleRestart() {
    if (busy) return
    setBusy('restart')
    try {
      const response = await api.restartEmployee(id)
      setFetched(response.data)
      await refresh()
      setStarts((count) => count + 1)
      addSuccess('重新啟動了，接續同一段對話')
    } catch (error: unknown) {
      addError(extractErrorMessage(error, '重新啟動失敗'))
      await refresh()
    } finally {
      setBusy(null)
    }
  }

  // can take a few seconds: claude is asked to quit before the session is killed
  async function handleStop() {
    if (busy) return
    setBusy('stop')
    try {
      const response = await api.stopEmployee(id)
      setFetched(response.data)
      addSuccess('下班了')
    } catch (error: unknown) {
      addError(extractErrorMessage(error, '下班失敗'))
    } finally {
      await refresh()
      setBusy(null)
    }
  }

  async function handleDismiss() {
    if (busy) return
    const name = employee?.name ?? id
    setBusy('dismiss')
    try {
      const response = await api.dismissEmployee(id)
      setDismissOpen(false)
      void refresh()
      navigate('/former', {
        state: routeNotice(`已解僱 ${name}，資料夾在 ~/office/.former/${response.data.id}`),
      })
    } catch (error: unknown) {
      addError(extractErrorMessage(error, '解僱失敗'))
      await refresh()
      setBusy(null)
    }
  }

  const handleProfileSaved = useCallback((name: string) => {
    addSuccess(`已儲存 ${name} 的資料`)
    void refresh()
    // the header reads `fetched` until the watcher's next read lists the new name
    setFetched((current) => (current ? { ...current, name } : current))
  }, [addSuccess, refresh])

  const running = employee?.running ?? false
  const info = employee
    ? deriveStatus(employee)
    : deriveStatus({ running: false, onDuty: false, lastEvent: '', lastEventDetail: '', lastEventMessage: '' })
  // this employee's pending approvals, answerable from the banner
  const approvals = allApprovals.filter((approval) => approval.employeeId === id)
  const needsYou = employee !== null && (info.attention || approvals.length > 0)
  // office.maxActive reached: no start (a restart is not limited)
  const startBlocked = startLimitReason(maxActive, active, running)
  // ended on its own (意外結束): starting again picks the conversation up
  const crashed = employee !== null && !running && info.key === 'error'
  const startButton = (
    <Button onClick={handleStart} disabled={busy !== null || startBlocked !== ''}>
      {busy === 'start' ? '啟動中…' : crashed ? '重新上班' : '上班'}
    </Button>
  )
  const infoPanel = (
    <InfoPanel
      id={id}
      employee={employee}
      terminal={terminalConnection}
      onEdit={() => setEditOpen(true)}
      manage={(
        <ManagePanel
          employee={employee}
          status={info}
          busy={busy}
          startButton={startButton}
          startBlocked={startBlocked}
          onInterrupt={handleInterrupt}
          onRestart={handleRestart}
          onStop={handleStop}
          onDismiss={() => setDismissOpen(true)}
        />
      )}
    />
  )

  return (
    <div className={styles.page}>
      <NotificationContainer errors={errors} successes={successes} onClose={removeNotification} />
      <TopBar>
        <nav className={styles.breadcrumb} aria-label="位置">
          <Link to="/">辦公室</Link>
          <span className={styles.crumbSep} aria-hidden="true">/</span>
          <span aria-current="page">{missing ? id : employee?.name ?? '…'}</span>
        </nav>
      </TopBar>

      {missing ? (
        <main className={styles.notFoundWrap}>
          <div className={styles.notFound}>
            <Avatar status="offline" size={96} />
            <p className={styles.notFoundCode}>404 // seat not found</p>
            <h1 className={styles.notFoundTitle}>找不到這位員工</h1>
            <p className={styles.notFoundText}>
              資料夾 <code>{id}</code> 沒有員工。
            </p>
            <Link to="/" className={styles.backLink}>← 回到辦公室</Link>
          </div>
        </main>
      ) : (
        <div className={styles.seat}>
          <aside className={styles.rail}>
            <Roster currentId={id} />
          </aside>

          <main className={styles.center}>
            <header className={styles.header}>
              <div className={styles.identity}>
                <span className={styles.bigAvatar}>
                  <Avatar status={info.key} size={64} title={`${employee?.name ?? id}：${info.label}`} />
                </span>
                <div className={styles.identityText}>
                  <div className={styles.nameRow}>
                    <h1 className={styles.name}>{employee?.name ?? '載入中…'}</h1>
                    {employee?.title && <span className={styles.role}>{employee.title}</span>}
                    {employee && <StatusPill status={info.key} label={info.label} />}
                  </div>
                  <p className={styles.sub}>
                    <code className={styles.folder}>~/office/{id}</code>
                    {employee && <span className={styles.detail}>{info.detail}</span>}
                  </p>
                </div>
              </div>
            </header>

            {/* narrow screens: the info panel folds under the header */}
            <details className={styles.infoStrip}>
              <summary className={styles.infoSummary}>
                <span className={styles.infoSummaryLabel}>員工資料 · 連線</span>
                <span className={styles.infoSummaryHint}>展開</span>
              </summary>
              <div className={styles.infoBody}>{infoPanel}</div>
            </details>

            {employee && needsYou && <AttentionBanner employee={employee} status={info} approvals={approvals} />}

            <section className={styles.stage} aria-label="終端機">
              <TerminalPanel
                id={id}
                running={running}
                starts={starts}
                focusSignal={employee && needsYou ? attentionKey(employee) : ''}
                onEnded={handleEnded}
                onConnection={setTerminalConnection}
                startButton={startButton}
                startNote={startBlocked}
              />
            </section>
          </main>

          <aside className={styles.side} aria-label="員工資料">
            {infoPanel}
          </aside>
        </div>
      )}

      {employee && dismissOpen && (
        <DismissDialog
          employee={employee}
          status={info}
          dismissing={busy === 'dismiss'}
          onConfirm={handleDismiss}
          onClose={() => setDismissOpen(false)}
        />
      )}

      {editOpen && (
        <ProfileDialog
          id={id}
          running={running}
          onClose={() => setEditOpen(false)}
          onSaved={handleProfileSaved}
          onRestart={handleRestart}
          onError={addError}
        />
      )}
    </div>
  )
}
