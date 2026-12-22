import { Link } from 'react-router-dom'
import Avatar from '../../components/avatar/Avatar'
import { StatusPill } from '../../components/employeeStatus/EmployeeStatus'
import { deriveStatus } from '../../components/employeeStatus/status'
import { useOffice } from '../../office/officeContext'
import styles from './roster.module.css'

interface RosterProps {
  currentId: string
}

// The team on the left of the seat: everyone, with their status, from the
// shared office watcher. Who needs you carries a pulsing mark.
export default function Roster({ currentId }: RosterProps) {
  const { employees: people, loading } = useOffice()
  const onDuty = people.filter((person) => person.running).length

  return (
    <nav className={styles.roster} aria-label="團隊">
      <div className={styles.head}>
        <h2 className={styles.title}>團隊</h2>
        {!loading && (
          <span className={styles.count}>
            <span className={styles.countOn}>{onDuty}</span> / {people.length} 上班中
          </span>
        )}
      </div>

      {loading ? (
        <ul className={styles.list} aria-hidden="true">
          {[0, 1, 2].map((n) => <li key={n} className={styles.skeleton} />)}
        </ul>
      ) : (
        <ul className={styles.list}>
          {people.map((person) => {
            const info = deriveStatus(person)
            const active = person.id === currentId
            return (
              <li key={person.id}>
                <Link
                  to={`/employees/${encodeURIComponent(person.id)}`}
                  className={`${styles.item} ${active ? styles.active : ''} ${info.attention ? styles[info.key] : ''}`}
                  aria-current={active ? 'page' : undefined}
                  title={`${person.name}${person.title ? `・${person.title}` : ''}（${info.label}：${info.detail}）`}
                >
                  <span className={styles.avatar}>
                    <Avatar status={info.key} size={34} />
                    {info.attention && <span className={styles.flag} aria-label="需要你處理">!</span>}
                  </span>
                  <span className={styles.text}>
                    <span className={styles.name}>{person.name}</span>
                    {person.title && <span className={styles.role}>{person.title}</span>}
                    <span className={styles.folder}>{person.id}</span>
                  </span>
                  <span className={styles.pill}>
                    <StatusPill status={info.key} label={info.label} size="sm" />
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      <Link to="/?hire=1" className={styles.hire}>
        <span aria-hidden="true">＋</span> 新增員工
      </Link>
    </nav>
  )
}
