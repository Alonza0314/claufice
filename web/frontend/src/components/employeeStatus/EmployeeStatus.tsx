import styles from './employeeStatus.module.css'

// The on/off duty badge: always text, the color only repeats it.
export default function EmployeeStatus({ running }: { running: boolean }) {
  return (
    <span className={`${styles.status} ${running ? styles.working : styles.off}`}>
      {running ? '上班中' : '下班'}
    </span>
  )
}
