import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import TopBar from '../../components/topbar/TopBar'
import Button from '../../components/button/button'
import Avatar from '../../components/avatar/Avatar'
import { StatusPill } from '../../components/employeeStatus/EmployeeStatus'
import { deriveStatus } from '../../components/employeeStatus/status'
import NotificationContainer from '../../components/notifications/NotificationContainer'
import { useNotifications } from '../../hooks/useNotifications'
import { api, extractErrorMessage } from '../../apiClient'
import type { Employee } from '../../api'
import { useOffice } from '../../office/officeContext'
import { attentionKey } from '../../office/attention'
import TerminalPanel from './TerminalPanel'
import AttentionBanner from './AttentionBanner'
import Roster from './Roster'
import InfoPanel, { type ConnectionState } from './InfoPanel'
import styles from './employee-page.module.css'

export default function EmployeePage() {
  const { id = '' } = useParams()
  // a fresh seat (state, socket, terminal) for every employee
  return <EmployeeSeat key={id} id={id} />
}

function EmployeeSeat({ id }: { id: string }) {
  const { errors, successes, addError, addSuccess, removeNotification } = useNotifications()
  // the shared office watcher keeps every employee fresh (every 3 s)
  const { employees, refresh } = useOffice()
  const listed = employees.find((person) => person.id === id) ?? null
  // read once on its own: tells a missing seat (404) apart, and shows the
  // employee before the watcher's next read
  const [fetched, setFetched] = useState<Employee | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [starting, setStarting] = useState(false)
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
    setStarting(true)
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
      setStarting(false)
    }
  }

  const running = employee?.running ?? false
  const info = employee
    ? deriveStatus(employee)
    : deriveStatus({ running: false, lastEvent: '', lastEventDetail: '', lastEventMessage: '' })
  const needsYou = employee !== null && info.attention
  const startButton = (
    <Button onClick={handleStart} disabled={starting}>
      {starting ? '啟動中…' : '上班'}
    </Button>
  )
  const infoPanel = (
    <InfoPanel
      id={id}
      employee={employee}
      terminal={terminalConnection}
      startButton={startButton}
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

            {employee && needsYou && <AttentionBanner employee={employee} status={info} />}

            <section className={styles.stage} aria-label="終端機">
              <TerminalPanel
                id={id}
                running={running}
                starts={starts}
                focusSignal={employee && needsYou ? attentionKey(employee) : ''}
                onEnded={handleEnded}
                onConnection={setTerminalConnection}
                startButton={startButton}
              />
            </section>
          </main>

          <aside className={styles.side} aria-label="員工資料">
            {infoPanel}
          </aside>
        </div>
      )}
    </div>
  )
}
