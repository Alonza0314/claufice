import { Link } from 'react-router-dom'
import type { Employee } from '../../api'
import Avatar from '../../components/avatar/Avatar'
import ApprovalCard from '../../components/approval/ApprovalCard'
import { deriveStatus } from '../../components/employeeStatus/status'
import type { QueueItem } from '../../office/officeContext'
import { seatPath } from '../../office/attention'
import { formatFull, formatRelative } from '../../lib/employeeFormat'
import styles from './panels.module.css'

interface WaitingPanelProps {
  queue: QueueItem[]
  loading: boolean
  now: number
}

// 「等你處理」(D3): pending approvals, answered right here (D4), and the
// other employees who need you, longest waiting first.
export default function WaitingPanel({ queue, loading, now }: WaitingPanelProps) {
  return (
    <section className={styles.panel} aria-labelledby="waiting-title">
      <div className={styles.head}>
        <h2 id="waiting-title" className={styles.title}>等你處理</h2>
        {!loading && <span className={`${styles.count} ${queue.length > 0 ? styles.countAlert : ''}`}>{queue.length}</span>}
      </div>

      {loading ? (
        <div className={styles.skeleton} aria-busy="true" aria-label="載入中" />
      ) : queue.length === 0 ? (
        <p className={styles.empty}>
          <span className={styles.okDot} aria-hidden="true" />
          目前沒有人在等你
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
            前往處理 <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </div>
  )
}
