import { Link } from 'react-router-dom'
import type { Employee } from '../../api'
import Avatar from '../../components/avatar/Avatar'
import { StatusPill } from '../../components/employeeStatus/EmployeeStatus'
import { deriveStatus } from '../../components/employeeStatus/status'
import { describeEvent } from '../../components/employeeStatus/events'
import { seatPath } from '../../office/attention'
import { formatFull, formatRelative } from '../../lib/employeeFormat'
import styles from './seat-map.module.css'

interface SeatMapProps {
  employees: Employee[]
  // "now" for relative times
  now: number
  onHire: () => void
}

// The office floor (D1): rows of desks on a tiled floor, one per employee,
// the figure at each desk posed by their status (Avatar). Whoever needs you
// gets a red frame and a raised "!"; the last desk is empty and hires.
export default function SeatMap({ employees, now, onHire }: SeatMapProps) {
  return (
    <section className={styles.floor} aria-labelledby="floor-title">
      <div className={styles.head}>
        <div>
          <p className={styles.kicker}>// FLOOR · ~/office</p>
          <h2 id="floor-title" className={styles.title}>座位</h2>
        </div>
        <p className={styles.meta}>點座位進去，在他的終端機裡交代工作</p>
      </div>

      <ul className={styles.desks}>
        {employees.map((employee, index) => (
          <Desk key={employee.id} employee={employee} now={now} index={index} />
        ))}
        <li className={styles.slot} style={{ animationDelay: `${Math.min(employees.length, 12) * 40}ms` }}>
          <button type="button" className={styles.emptyDesk} onClick={onHire}>
            <span className={styles.emptyStation} aria-hidden="true">
              <span className={styles.plus}>＋</span>
              <span className={styles.tabletop} />
            </span>
            <span className={styles.emptyTitle}>空位</span>
            <span className={styles.emptyHint}>新增員工</span>
          </button>
        </li>
      </ul>
    </section>
  )
}

function Desk({ employee, now, index }: { employee: Employee, now: number, index: number }) {
  const status = deriveStatus(employee)
  const ago = employee.lastEventAt ? formatRelative(employee.lastEventAt, now) : ''
  return (
    <li className={styles.slot} style={{ animationDelay: `${Math.min(index, 12) * 40}ms` }}>
      <Link
        className={`${styles.desk} ${styles[status.key]} ${status.attention ? styles.needsYou : ''}`}
        to={seatPath(employee.id)}
        aria-label={`${employee.name}${employee.title ? `（${employee.title}）` : ''}，${status.label}：${status.detail}`}
      >
        <span className={styles.station}>
          <Avatar status={status.key} size={88} />
          <span className={styles.tabletop} aria-hidden="true" />
          {status.attention && <span className={styles.flag} aria-hidden="true">!</span>}
        </span>
        <span className={styles.plate}>
          <span className={styles.name}>{employee.name}</span>
          {employee.title && <span className={styles.role}>{employee.title}</span>}
          <StatusPill status={status.key} label={status.label} size="sm" />
          <span className={styles.activity} title={describeEvent(employee.lastEvent, employee.lastEventDetail)}>
            {status.detail}
          </span>
          {ago && (
            <time className={styles.ago} dateTime={employee.lastEventAt} title={formatFull(employee.lastEventAt)}>
              {ago}
            </time>
          )}
        </span>
      </Link>
    </li>
  )
}
