import { useCallback, useEffect, useId, useState } from 'react'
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
import { useI18n } from '../../i18n'
import { startLimitReason, useOffice } from '../../office/officeContext'
import { attentionKey } from '../../office/attention'
import TerminalPanel from './TerminalPanel'
import TerminalTabs from './TerminalTabs'
import { panelId, tabId, type TerminalTab } from './terminalTabIds'
import EndShellDialog from './EndShellDialog'
import AttentionBanner from './AttentionBanner'
import Roster from './Roster'
import InfoPanel, { type ConnectionState } from './InfoPanel'
import ManagePanel, { type SeatAction } from './ManagePanel'
import DismissDialog from './DismissDialog'
import ProfileDialog from './ProfileDialog'
import FilesPanel from './files/FilesPanel'
import styles from './employee-page.module.css'
import terminalStyles from './terminal.module.css'

// the backend's limit of shells per employee (POST answers 409 past it)
const maxShells = 10

export default function EmployeePage() {
  const { id = '' } = useParams()
  // a fresh seat (state, socket, terminal) for every employee
  return <EmployeeSeat key={id} id={id} />
}

function EmployeeSeat({ id }: { id: string }) {
  const { t } = useI18n()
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
  // the terminal tab chosen; a shell connects the first time its tab is
  // opened, then its panel stays mounted (hidden) so its screen is kept
  const [chosenTab, setChosenTab] = useState<TerminalTab>('claude')
  // the 「檔案」 panel reads the upload area the first time its tab is
  // opened, then stays mounted (hidden) like the shells
  const [filesOpened, setFilesOpened] = useState(false)
  // shells with a mounted panel, and those of them that ended on their own
  // (their tab stays, showing 「已結束」, until it is closed)
  const [openedShells, setOpenedShells] = useState<number[]>([])
  const [endedShells, setEndedShells] = useState<number[]>([])
  // tabs closed while the office state may still list them
  const [closingShells, setClosingShells] = useState<number[]>([])
  // bumped when a number is handed out again: a fresh panel for the new shell
  const [shellGenerations, setShellGenerations] = useState<Record<number, number>>({})
  // bumped when a tab is clicked: focus that terminal
  const [focusRequests, setFocusRequests] = useState<Record<string, number>>({})
  const [endShellTarget, setEndShellTarget] = useState<number | null>(null)
  const [endingShell, setEndingShell] = useState(false)
  const [addingShell, setAddingShell] = useState(false)
  const tabIdBase = useId()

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
          addError(extractErrorMessage(error, t('seat.loadFailed')))
        }
      })
    return () => {
      cancelled = true
    }
  }, [id, addError, t])

  const employee = listed ?? fetched
  const missing = notFound && !listed

  const handleEnded = useCallback(() => {
    void refresh()
  }, [refresh])

  // the shell tabs: the open shells, plus mounted panels the office state
  // does not list (yet: just created; or anymore: ended, not closed)
  const listedShells = employee?.shells ?? []
  const shellTabs = [...new Set([...listedShells, ...openedShells])]
    .filter((shell) => !closingShells.includes(shell))
    .sort((a, b) => a - b)
  // the chosen shell is gone (ended elsewhere, never opened here): Claude
  const tab: TerminalTab = typeof chosenTab !== 'number' || shellTabs.includes(chosenTab) ? chosenTab : 'claude'
  const addBlocked = listedShells.length >= maxShells ? t('seat.shellLimit', { max: maxShells }) : ''

  const refreshShells = useCallback(() => {
    void refresh()
  }, [refresh])

  const selectTab = useCallback((next: TerminalTab, how: 'pointer' | 'keyboard') => {
    setChosenTab(next)
    if (typeof next === 'number') setOpenedShells((current) => (current.includes(next) ? current : [...current, next]))
    else if (next === 'files') setFilesOpened(true)
    if (how === 'pointer') {
      setFocusRequests((current) => ({ ...current, [next]: (current[next] ?? 0) + 1 }))
    }
  }, [])

  const handleShellEnded = useCallback((shell: number) => {
    setEndedShells((current) => (current.includes(shell) ? current : [...current, shell]))
    void refresh()
  }, [refresh])

  // drop a shell's tab and panel; the selection moves to a neighbour (the
  // 「檔案」 tab sits left of the first shell)
  async function closeShellTab(shell: number) {
    const index = shellTabs.indexOf(shell)
    if (tab === shell) {
      const rest = shellTabs.filter((other) => other !== shell)
      setChosenTab(rest[index] ?? rest[index - 1] ?? 'files')
    }
    setOpenedShells((current) => current.filter((other) => other !== shell))
    setEndedShells((current) => current.filter((other) => other !== shell))
    setClosingShells((current) => [...current, shell])
    await refresh()
    setClosingShells((current) => current.filter((other) => other !== shell))
  }

  // ×: an ended shell just closes, a running one asks first
  function handleCloseShell(shell: number) {
    if (endedShells.includes(shell)) {
      void closeShellTab(shell)
    } else {
      setEndShellTarget(shell)
    }
  }

  async function handleEndShell() {
    if (endingShell || endShellTarget === null) return
    const shell = endShellTarget
    setEndingShell(true)
    try {
      await api.endShell(id, shell)
      setEndShellTarget(null)
      addSuccess(t('seat.shellEnded', { shell }))
      await closeShellTab(shell)
    } catch (error: unknown) {
      addError(extractErrorMessage(error, t('seat.endShellFailed')))
      await refresh()
    } finally {
      setEndingShell(false)
    }
  }

  async function handleAddShell() {
    if (addingShell) return
    setAddingShell(true)
    try {
      const response = await api.createShell(id)
      const shell = response.data.number
      // the number may be one whose ended tab is still here: start afresh
      setEndedShells((current) => current.filter((other) => other !== shell))
      setShellGenerations((current) => ({ ...current, [shell]: (current[shell] ?? 0) + 1 }))
      selectTab(shell, 'pointer')
      await refresh()
    } catch (error: unknown) {
      addError(extractErrorMessage(error, t('seat.addShellFailed')))
      await refresh()
    } finally {
      setAddingShell(false)
    }
  }

  async function handleStart() {
    if (busy) return
    setBusy('start')
    try {
      const response = await api.startEmployee(id)
      setFetched(response.data)
      await refresh()
      setStarts((count) => count + 1)
      addSuccess(t('seat.started'))
    } catch (error: unknown) {
      addError(extractErrorMessage(error, t('seat.startFailed')))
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
      addSuccess(t('seat.interrupted'))
    } catch (error: unknown) {
      addError(extractErrorMessage(error, t('seat.interruptFailed')))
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
      addSuccess(t('seat.restarted'))
    } catch (error: unknown) {
      addError(extractErrorMessage(error, t('seat.restartFailed')))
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
      addSuccess(t('seat.stopped'))
    } catch (error: unknown) {
      addError(extractErrorMessage(error, t('seat.stopFailed')))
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
        state: routeNotice(t('seat.dismissed', { name, folder: response.data.id })),
      })
    } catch (error: unknown) {
      addError(extractErrorMessage(error, t('seat.dismissFailed')))
      await refresh()
      setBusy(null)
    }
  }

  const handleProfileSaved = useCallback((name: string) => {
    addSuccess(t('seat.profileSaved', { name }))
    void refresh()
    // the header reads `fetched` until the watcher's next read lists the new name
    setFetched((current) => (current ? { ...current, name } : current))
  }, [addSuccess, refresh, t])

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
      {busy === 'start' ? t('seat.starting') : crashed ? t('seat.startAgain') : t('seat.start')}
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

  const [notFoundBefore, notFoundAfter = ''] = t('seat.notFound.text').split('{folder}')

  return (
    <div className={styles.page}>
      <NotificationContainer errors={errors} successes={successes} onClose={removeNotification} />
      <TopBar>
        <nav className={styles.breadcrumb} aria-label={t('seat.breadcrumb')}>
          <Link to="/">{t('seat.office')}</Link>
          <span className={styles.crumbSep} aria-hidden="true">/</span>
          <span aria-current="page">{missing ? id : employee?.name ?? '…'}</span>
        </nav>
      </TopBar>

      {missing ? (
        <main className={styles.notFoundWrap}>
          <div className={styles.notFound}>
            <Avatar status="offline" size={96} />
            <p className={styles.notFoundCode}>404 // seat not found</p>
            <h1 className={styles.notFoundTitle}>{t('seat.notFound.title')}</h1>
            <p className={styles.notFoundText}>
              {notFoundBefore}<code>{id}</code>{notFoundAfter}
            </p>
            <Link to="/" className={styles.backLink}>{t('seat.notFound.back')}</Link>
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
                  <Avatar status={info.key} size={64} title={t('seat.avatarTitle', { name: employee?.name ?? id, status: info.label })} />
                </span>
                <div className={styles.identityText}>
                  <div className={styles.nameRow}>
                    <h1 className={styles.name}>{employee?.name ?? t('seat.loading')}</h1>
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
                <span className={styles.infoSummaryLabel}>{t('seat.infoStrip')}</span>
                <span className={styles.infoSummaryHint}>{t('seat.infoStripHint')}</span>
              </summary>
              <div className={styles.infoBody}>{infoPanel}</div>
            </details>

            {employee && needsYou && (
              <AttentionBanner
                employee={employee}
                status={info}
                approvals={approvals}
                onShowClaude={tab === 'claude' ? undefined : () => selectTab('claude', 'pointer')}
              />
            )}

            <section className={styles.stage} aria-label={t('seat.terminal')}>
              <TerminalTabs
                idBase={tabIdBase}
                current={tab}
                shells={shellTabs}
                ended={endedShells}
                onSelect={selectTab}
                onClose={handleCloseShell}
                onAdd={handleAddShell}
                adding={addingShell}
                addBlocked={addBlocked}
              />
              <div
                role="tabpanel"
                id={panelId(tabIdBase, 'claude')}
                aria-labelledby={tabId(tabIdBase, 'claude')}
                className={terminalStyles.tabPanel}
                hidden={tab !== 'claude'}
              >
                <TerminalPanel
                  id={id}
                  running={running}
                  starts={starts}
                  visible={tab === 'claude'}
                  focusSignal={employee && needsYou ? attentionKey(employee) : ''}
                  focusRequest={focusRequests.claude ?? 0}
                  onEnded={handleEnded}
                  onConnection={setTerminalConnection}
                  startButton={startButton}
                  startNote={startBlocked}
                />
              </div>
              <div
                role="tabpanel"
                id={panelId(tabIdBase, 'files')}
                aria-labelledby={tabId(tabIdBase, 'files')}
                className={terminalStyles.tabPanel}
                hidden={tab !== 'files'}
              >
                {filesOpened && (
                  <FilesPanel
                    id={id}
                    visible={tab === 'files'}
                    onError={addError}
                    onSuccess={addSuccess}
                  />
                )}
              </div>
              {shellTabs.map((shell) => (
                <div
                  key={shell}
                  role="tabpanel"
                  id={panelId(tabIdBase, shell)}
                  aria-labelledby={tabId(tabIdBase, shell)}
                  className={terminalStyles.tabPanel}
                  hidden={tab !== shell}
                >
                  {openedShells.includes(shell) && (
                    <TerminalPanel
                      key={shellGenerations[shell] ?? 0}
                      id={id}
                      shell={shell}
                      running
                      starts={0}
                      visible={tab === shell}
                      focusSignal=""
                      focusRequest={focusRequests[shell] ?? 0}
                      onEnded={() => handleShellEnded(shell)}
                      onOpened={refreshShells}
                      onClose={() => void closeShellTab(shell)}
                    />
                  )}
                </div>
              ))}
            </section>
          </main>

          <aside className={styles.side} aria-label={t('seat.info')}>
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

      {endShellTarget !== null && (
        <EndShellDialog
          id={id}
          shell={endShellTarget}
          ending={endingShell}
          onConfirm={handleEndShell}
          onClose={() => setEndShellTarget(null)}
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
