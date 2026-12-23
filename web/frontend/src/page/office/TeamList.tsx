import { Link } from 'react-router-dom'
import type { Employee } from '../../api'
import Avatar from '../../components/avatar/Avatar'
import { StatusPill } from '../../components/employeeStatus/EmployeeStatus'
import { deriveStatus } from '../../components/employeeStatus/status'
import { seatPath } from '../../office/attention'
import { useOffice } from '../../office/officeContext'
import { useI18n } from '../../i18n'
import styles from './panels.module.css'

interface TeamListProps {
  employees: Employee[]
  onHire: () => void
}

// The phone's office (D6): the team as a plain list instead of the seat map,
// whoever needs you first; a tap opens the seat.
export default function TeamList({ employees, onHire }: TeamListProps) {
  const { t } = useI18n()
  const sorted = [...employees].sort((a, b) => Number(deriveStatus(b).attention) - Number(deriveStatus(a).attention))
  const { maxActive, active } = useOffice()
  const onDuty = employees.filter((employee) => employee.running).length
  return (
    <section className={styles.panel} aria-labelledby="team-title">
      <div className={styles.head}>
        <h2 id="team-title" className={styles.title}>{t('office.team.title')}</h2>
        <span className={styles.count}>
          {maxActive > 0
            ? t('office.team.onDutyLimit', { active, max: maxActive })
            : t('office.team.onDuty', { onDuty, total: employees.length })}
        </span>
      </div>
      <ul className={styles.team}>
        {sorted.map((employee) => {
          const status = deriveStatus(employee)
          return (
            <li key={employee.id}>
              <Link
                to={seatPath(employee.id)}
                className={`${styles.member} ${status.attention ? styles.memberAlert : ''}`}
                aria-label={t('office.team.memberLabel', { name: employee.name, status: status.label, detail: status.detail })}
              >
                <Avatar status={status.key} size={40} />
                <span className={styles.memberText}>
                  <span className={styles.memberName}>
                    {employee.name}
                    {employee.title && <span className={styles.memberRole}>{employee.title}</span>}
                  </span>
                  <span className={styles.memberDetail}>{status.detail}</span>
                </span>
                <StatusPill status={status.key} label={status.label} size="sm" />
              </Link>
            </li>
          )
        })}
      </ul>
      <button type="button" className={styles.hire} onClick={onHire}>
        <span aria-hidden="true">＋</span> {t('office.team.hire')}
      </button>
    </section>
  )
}
