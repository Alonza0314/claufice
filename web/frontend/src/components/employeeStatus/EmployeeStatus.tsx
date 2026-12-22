import type { StatusKey } from './status'
import styles from './employeeStatus.module.css'

interface StatusPillProps {
  status: StatusKey
  label: string
  size?: 'sm' | 'md'
}

// A status pill: a glowing light plus the label. Always text, the color
// only repeats it.
export function StatusPill({ status, label, size = 'md' }: StatusPillProps) {
  return (
    <span className={`${styles.pill} ${styles[status]} ${size === 'sm' ? styles.sm : ''}`}>
      <span className={styles.light} aria-hidden="true" />
      {label}
    </span>
  )
}
