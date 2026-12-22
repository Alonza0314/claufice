import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Sidebar from '../../components/sidebar/Sidebar'
import Button from '../../components/button/button'
import EmployeeStatus from '../../components/employeeStatus/EmployeeStatus'
import { describeEvent } from '../../components/employeeStatus/events'
import NotificationContainer from '../../components/notifications/NotificationContainer'
import { useNotifications } from '../../hooks/useNotifications'
import { api, extractErrorMessage } from '../../apiClient'
import type { Employee } from '../../api'
import ChatPanel from './ChatPanel'
import TerminalPanel from './TerminalPanel'
import styles from './employee-page.module.css'

type Tab = 'chat' | 'terminal'

export default function EmployeePage() {
  const { id = '' } = useParams()
  // a fresh seat (state, sockets, terminal) for every employee
  return <EmployeeSeat key={id} id={id} />
}

function EmployeeSeat({ id }: { id: string }) {
  const { errors, successes, addError, addSuccess, removeNotification } = useNotifications()
  const [employee, setEmployee] = useState<Employee | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [tab, setTab] = useState<Tab>('chat')
  const [starting, setStarting] = useState(false)
  // bumped on every start, so the terminal attaches to the new session
  const [starts, setStarts] = useState(0)

  const refresh = useCallback(() => {
    return api.getEmployee(id)
      .then((response) => {
        setEmployee(response.data)
        setNotFound(false)
      })
      .catch((error: unknown) => {
        const status = (error as { response?: { status?: number } }).response?.status
        if (status === 404) {
          setNotFound(true)
        } else {
          addError(extractErrorMessage(error, '讀不到員工資料'))
        }
      })
  }, [id, addError])

  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, 5000)
    return () => clearInterval(timer)
  }, [refresh])

  // the chat socket reports running / lastEvent every couple of seconds
  const handleStatus = useCallback((running: boolean, lastEvent: string) => {
    setEmployee((current) => current && (current.running !== running || current.lastEvent !== lastEvent)
      ? { ...current, running, lastEvent }
      : current)
  }, [])

  async function handleStart() {
    setStarting(true)
    try {
      const response = await api.startEmployee(id)
      setEmployee(response.data)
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
  const startButton = (
    <Button onClick={handleStart} disabled={starting}>
      {starting ? '啟動中…' : '上班'}
    </Button>
  )

  return (
    <div className={styles.layout}>
      <NotificationContainer errors={errors} successes={successes} onClose={removeNotification} />
      <Sidebar />

      <main className={styles.content}>
        {notFound ? (
          <div className={styles.notFound}>
            <h2>找不到這位員工</h2>
            <p>資料夾 <code>{id}</code> 沒有員工。<Link to="/">回到辦公室</Link></p>
          </div>
        ) : (
          <>
            <header className={styles.header}>
              <div className={styles.headerMain}>
                <p className={styles.breadcrumb}><Link to="/">辦公室</Link> / 座位</p>
                <h2 className={styles.title}>{employee?.name ?? '載入中…'}</h2>
                <p className={styles.meta}>
                  <span className={styles.folder}>{id}</span>
                  {employee && (
                    <>
                      <EmployeeStatus running={running} />
                      <span>最後動靜：{describeEvent(employee.lastEvent)}</span>
                    </>
                  )}
                </p>
              </div>
              {employee && !running && startButton}
            </header>

            <div className={styles.tabs} role="tablist" aria-label="和員工互動的方式">
              <button
                type="button"
                role="tab"
                id="tab-chat"
                aria-selected={tab === 'chat'}
                aria-controls="panel-chat"
                className={`${styles.tab} ${tab === 'chat' ? styles.tabActive : ''}`}
                onClick={() => setTab('chat')}
              >
                對話
              </button>
              <button
                type="button"
                role="tab"
                id="tab-terminal"
                aria-selected={tab === 'terminal'}
                aria-controls="panel-terminal"
                className={`${styles.tab} ${tab === 'terminal' ? styles.tabActive : ''}`}
                onClick={() => setTab('terminal')}
              >
                終端機
              </button>
            </div>

            {/* both stay mounted so switching tabs keeps the sockets open */}
            <section
              id="panel-chat"
              role="tabpanel"
              aria-labelledby="tab-chat"
              className={`${styles.panel} ${tab === 'chat' ? '' : styles.hidden}`}
            >
              <ChatPanel
                id={id}
                employee={employee}
                onStatus={handleStatus}
                onShowTerminal={() => setTab('terminal')}
                onError={addError}
              />
            </section>
            <section
              id="panel-terminal"
              role="tabpanel"
              aria-labelledby="tab-terminal"
              className={`${styles.panel} ${tab === 'terminal' ? '' : styles.hidden}`}
            >
              <TerminalPanel
                id={id}
                running={running}
                starts={starts}
                visible={tab === 'terminal'}
                onEnded={refresh}
                startButton={startButton}
              />
            </section>
          </>
        )}
      </main>
    </div>
  )
}
