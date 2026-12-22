import type { Employee } from '../api'
import Avatar from '../components/avatar/Avatar'
import { deriveStatus } from '../components/employeeStatus/status'
import styles from '../components/notifications/toast.module.css'

export interface AttentionToast {
  // attentionKey of the reason it was shown for
  key: string
  employee: Employee
}

interface AttentionToastsProps {
  toasts: AttentionToast[]
  onClose: (id: string) => void
  onOpen: (id: string) => void
}

// "<name> needs you" toasts, bottom right. They stay until answered,
// dismissed or replaced by a newer reason (OfficeProvider).
export default function AttentionToasts({ toasts, onClose, onOpen }: AttentionToastsProps) {
  if (toasts.length === 0) return null
  return (
    <div className={`${styles.stack} ${styles.attentionStack}`} aria-live="polite">
      {toasts.map(({ employee }) => {
        const status = deriveStatus(employee)
        return (
          <div
            key={employee.id}
            className={`${styles.toast} ${styles.attention} ${status.key === 'error' ? styles.error : styles.waiting}`}
            role="status"
          >
            <span className={styles.attentionAvatar}>
              <Avatar status={status.key} size={40} />
            </span>
            <span className={styles.attentionBody}>
              <span className={styles.attentionTitle}>
                <strong>{employee.name}</strong>
                <span className={styles.attentionLabel}>{status.label}</span>
              </span>
              <span className={styles.attentionDetail}>{status.detail}</span>
              <button type="button" className={styles.attentionGo} onClick={() => onOpen(employee.id)}>
                前往處理 <span aria-hidden="true">→</span>
              </button>
            </span>
            <button
              type="button"
              className={styles.closeButton}
              onClick={() => onClose(employee.id)}
              aria-label={`先不管 ${employee.name}`}
            >
              ×
            </button>
          </div>
        )
      })}
    </div>
  )
}
