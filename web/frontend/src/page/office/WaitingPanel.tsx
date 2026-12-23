import { Link } from 'react-router-dom'
import type { Employee } from '../../api'
import Avatar from '../../components/avatar/Avatar'
import ApprovalCard from '../../components/approval/ApprovalCard'
import { deriveStatus } from '../../components/employeeStatus/status'
import type { QueueItem } from '../../office/officeContext'
import { seatPath } from '../../office/attention'
import { formatFull, formatRelative } from '../../lib/employeeFormat'
import { useI18n } from '../../i18n'
import styles from './panels.module.css'

interface WaitingPanelProps {
  queue: QueueItem[]
  loading: boolean
  now: number
}

// 「等你處理」(D3): pending approvals, answered right here (D4), and the
// other employees who need you, longest waiting first.
export default function WaitingPanel({ queue, loading, now }: WaitingPanelProps) {
  const { t } = useI18n()
  return (
    <section className={styles.panel} aria-labelledby="waiting-title">
      <div className={styles.head}>
        <h2 id="waiting-title" className={styles.title}>{t('office.waiting.title')}</h2>
        {!loading && <span className={`${styles.count} ${queue.length > 0 ? styles.countAlert : ''}`}>{queue.length}</span>}
      </div>

      {loading ? (
        <div className={styles.skeleton} aria-busy="true" aria-label={t('office.loading')} />
      ) : queue.length === 0 ? (
        <p className={styles.empty}>
          <span className={styles.okDot} aria-hidden="true" />
          {t('office.waiting.none')}
        </p>
      ) : (
        <ul className={styles.queue}>
          {queue.map((item) => (
            <li key={item.id}>
              {item.kind === 'approval'
                ? <ApprovalCard approval={item.approval} employee={item.employee} />
                : <WaitingPerson employee={item.employee} since={item.since} now={now} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function WaitingPerson({ employee, since, now }: { employee: Employee, since: number, now: number }) {
  const { t } = useI18n()
  const status = deriveStatus(employee)
  const at = since ? new Date(since).toISOString() : ''
  return (
    <div className={`${styles.person} ${styles[status.key]}`}>
      <Avatar status={status.key} size={38} />
      <div className={styles.personText}>
        <p className={styles.personTop}>
          <strong className={styles.personName}>{employee.name}</strong>
          <span className={styles.personLabel}>{status.label}</span>
        </p>
        <p className={styles.personDetail}>{status.detail}</p>
        <div className={styles.personFoot}>
          {at && (
            <time className={styles.time} dateTime={at} title={formatFull(at)}>{formatRelative(at, now)}</time>
          )}
          <Link to={seatPath(employee.id)} className={styles.go}>
            {t('office.waiting.go')} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </div>
  )
}
