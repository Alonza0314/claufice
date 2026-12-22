import { useEffect, useId, useState, type ReactNode } from 'react'
import { describeEvent } from '../../components/employeeStatus/events'
import type { Employee } from '../../api'
import { socketStateLabels, type SocketState } from '../../ws/reconnectingSocket'
import { formatDate, formatFull, formatRelative, permissionLabel, shortSessionId } from '../../lib/employeeFormat'
import styles from './info-panel.module.css'

// a socket's state as the seat shows it; 'off' = not attached because the
// employee is off duty
export type ConnectionState = SocketState | 'off'

const connectionLabels: Record<ConnectionState, string> = { ...socketStateLabels, off: '沒在上班' }

interface InfoPanelProps {
  id: string
  employee: Employee | null
  terminal: ConnectionState
  startButton: ReactNode
}

// The right side of the seat: who this is, the connections, management.
export default function InfoPanel({ id, employee, terminal, startButton }: InfoPanelProps) {
  const running = employee?.running ?? false
  // rendered twice (side panel and the narrow layout's strip): unique ids
  const uid = useId()

  // keep "3 分鐘前" fresh
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className={styles.panel}>
      <section className={styles.card} aria-labelledby={`${uid}-profile`}>
        <h3 id={`${uid}-profile`} className={styles.cardTitle}>員工資料</h3>
        <dl className={styles.fields}>
          <Field label="名字">{employee?.name ?? '…'}</Field>
          <Field label="資料夾"><code className={styles.mono}>~/office/{id}</code></Field>
          <Field label="權限">
            {employee ? (
              <>
                {permissionLabel(employee.permissionMode)}
                <code className={styles.tag}>{employee.permissionMode}</code>
              </>
            ) : '…'}
          </Field>
          <Field label="Session">
            {employee?.sessionId ? <SessionId value={employee.sessionId} /> : <span className={styles.muted}>還沒開始過</span>}
          </Field>
          <Field label="入職">
            <code className={styles.mono} title={formatFull(employee?.createdAt)}>{formatDate(employee?.createdAt)}</code>
          </Field>
          <Field label="最後動靜">
            {employee ? (
              <span className={styles.event}>
                {describeEvent(employee.lastEvent, employee.lastEventDetail)}
                {employee.lastEventAt && (
                  <time className={styles.time} dateTime={employee.lastEventAt} title={formatFull(employee.lastEventAt)}>
                    {formatRelative(employee.lastEventAt, now)}
                  </time>
                )}
              </span>
            ) : '…'}
          </Field>
        </dl>
      </section>

      <section className={styles.card} aria-labelledby={`${uid}-links`}>
        <h3 id={`${uid}-links`} className={styles.cardTitle}>連線</h3>
        <ul className={styles.links}>
          <ConnectionRow name="終端機" path="terminal" state={terminal} />
        </ul>
      </section>

      <section className={styles.card} aria-labelledby={`${uid}-manage`}>
        <h3 id={`${uid}-manage`} className={styles.cardTitle}>管理</h3>
        {employee && !running ? (
          <div className={styles.manage}>
            <p className={styles.note}>他現在下班了。上班後會在 tmux 裡開啟 claude，接著上一次的工作階段。</p>
            {startButton}
          </div>
        ) : (
          <p className={styles.note}>{employee ? '正在上班。' : '讀取中…'}</p>
        )}
      </section>
    </div>
  )
}

function Field({ label, children }: { label: string, children: ReactNode }) {
  return (
    <div className={styles.field}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function ConnectionRow({ name, path, state }: { name: string, path: string, state: ConnectionState }) {
  return (
    <li className={`${styles.link} ${styles[state]}`}>
      <span className={styles.light} aria-hidden="true" />
      <span className={styles.linkName}>{name}</span>
      <code className={styles.linkPath}>ws://…/{path}</code>
      <span className={styles.linkState}>{connectionLabels[state]}</span>
    </li>
  )
}

function SessionId({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      // no clipboard API (plain http on a LAN address): the old way
      const area = document.createElement('textarea')
      area.value = value
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      area.remove()
    }
    setCopied(true)
  }

  return (
    <span className={styles.session}>
      <code className={styles.mono} title={value}>{shortSessionId(value)}</code>
      <button type="button" className={styles.copy} onClick={copy} aria-label="複製 session id">
        {copied ? '已複製' : '複製'}
      </button>
    </span>
  )
}
