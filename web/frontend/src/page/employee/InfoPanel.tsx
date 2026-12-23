import { useEffect, useId, useState, type ReactNode } from 'react'
import { describeEvent } from '../../components/employeeStatus/events'
import type { Employee } from '../../api'
import type { SocketState } from '../../ws/reconnectingSocket'
import { formatDate, formatFull, formatRelative, shortSessionId } from '../../lib/employeeFormat'
import { useI18n, type MessageKey } from '../../i18n'
import { permissionModeLabel } from '../office/permissionModes'
import styles from './info-panel.module.css'

// a socket's state as the seat shows it; 'off' = not attached because the
// employee is off duty
export type ConnectionState = SocketState | 'off'

const connectionLabelKeys: Record<ConnectionState, MessageKey> = {
  connecting: 'seat.connection.connecting',
  open: 'seat.connection.open',
  reconnecting: 'seat.connection.reconnecting',
  stopped: 'seat.connection.stopped',
  off: 'seat.connection.off',
}

interface InfoPanelProps {
  id: string
  employee: Employee | null
  terminal: ConnectionState
  // the 管理 card's content (ManagePanel)
  manage: ReactNode
  // opens the profile dialog
  onEdit: () => void
}

// The right side of the seat: who this is, the connections, management.
export default function InfoPanel({ id, employee, terminal, manage, onEdit }: InfoPanelProps) {
  // rendered twice (side panel and the narrow layout's strip): unique ids
  const uid = useId()
  const { t } = useI18n()

  // keep "3 分鐘前" fresh
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className={styles.panel}>
      <section className={styles.card} aria-labelledby={`${uid}-profile`}>
        <div className={styles.cardHead}>
          <h3 id={`${uid}-profile`} className={styles.cardTitle}>{t('seat.profile.title')}</h3>
          <button type="button" className={styles.edit} onClick={onEdit} disabled={!employee}>
            <PencilIcon />
            {t('seat.profile.edit')}
          </button>
        </div>
        <dl className={styles.fields}>
          <Field label={t('seat.field.name')}>{employee?.name ?? '…'}</Field>
          <Field label={t('seat.field.title')}>
            {employee ? (employee.title || <span className={styles.muted}>{t('seat.field.notSet')}</span>) : '…'}
          </Field>
          <Field label={t('seat.field.folder')}><code className={styles.mono}>~/office/{id}</code></Field>
          <Field label={t('seat.field.permission')}>
            {employee ? (
              <>
                {permissionModeLabel(employee.permissionMode)}
                <code className={styles.tag}>{employee.permissionMode}</code>
              </>
            ) : '…'}
          </Field>
          <Field label={t('seat.field.session')}>
            {employee?.sessionId ? <SessionId value={employee.sessionId} /> : <span className={styles.muted}>{t('seat.field.neverStarted')}</span>}
          </Field>
          <Field label={t('seat.field.hired')}>
            <code className={styles.mono} title={formatFull(employee?.createdAt)}>{formatDate(employee?.createdAt)}</code>
          </Field>
          <Field label={t('seat.field.lastEvent')}>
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
        <h3 id={`${uid}-links`} className={styles.cardTitle}>{t('seat.links.title')}</h3>
        <ul className={styles.links}>
          <ConnectionRow name={t('seat.links.terminal')} path="terminal" state={terminal} />
        </ul>
      </section>

      <section className={styles.card} aria-labelledby={`${uid}-manage`}>
        <h3 id={`${uid}-manage`} className={styles.cardTitle}>{t('seat.manage.title')}</h3>
        {manage}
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
  const { t } = useI18n()
  return (
    <li className={`${styles.link} ${styles[state]}`}>
      <span className={styles.light} aria-hidden="true" />
      <span className={styles.linkName}>{name}</span>
      <code className={styles.linkPath}>ws://…/{path}</code>
      <span className={styles.linkState}>{t(connectionLabelKeys[state])}</span>
    </li>
  )
}

function SessionId({ value }: { value: string }) {
  const { t } = useI18n()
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
      <button type="button" className={styles.copy} onClick={copy} aria-label={t('seat.copySession')}>
        {copied ? t('seat.copied') : t('seat.copy')}
      </button>
    </span>
  )
}

function PencilIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 20h4L19 9l-4-4L4 16v4z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
    </svg>
  )
}
