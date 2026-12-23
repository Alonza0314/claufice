import type { Approval, Employee } from '../api'
import Avatar from '../components/avatar/Avatar'
import { deriveStatus } from '../components/employeeStatus/status'
import { approvalLine } from '../lib/employeeFormat'
import { useI18n } from '../i18n'
import styles from '../components/notifications/toast.module.css'

// One per employee: the newest reason they need you.
export type AttentionToast =
  // key: attentionKey of the reason it was shown for
  | { kind: 'employee', employeeId: string, key: string, employee: Employee }
  // key: the approval's id
  | { kind: 'approval', employeeId: string, key: string, employee: Employee | null, approval: Approval }

// a short line about something the office did for you (an approval sent,
// one that was already handled), gone after a few seconds
export interface OfficeNotice {
  id: number
  message: string
  tone: 'info' | 'error'
}

interface AttentionToastsProps {
  toasts: AttentionToast[]
  notices: OfficeNotice[]
  onClose: (employeeId: string) => void
  onOpen: (employeeId: string) => void
  onCloseNotice: (id: number) => void
}

// "<name> needs you" toasts, bottom right. They stay until answered,
// dismissed or replaced by a newer reason (OfficeProvider).
export default function AttentionToasts({ toasts, notices, onClose, onOpen, onCloseNotice }: AttentionToastsProps) {
  const { t } = useI18n()
  if (toasts.length === 0 && notices.length === 0) return null
  return (
    <div className={`${styles.stack} ${styles.attentionStack}`} aria-live="polite">
      {notices.map((notice) => (
        <div
          key={`notice-${notice.id}`}
          className={`${styles.toast} ${notice.tone === 'error' ? styles.error : styles.success}`}
          role="status"
        >
          <span className={styles.message}>{notice.message}</span>
          <button
            type="button"
            className={styles.closeButton}
            onClick={() => onCloseNotice(notice.id)}
            aria-label={t('common.close')}
          >
            ×
          </button>
        </div>
      ))}
      {toasts.map((toast) => {
        let name: string
        let label: string
        let detail: string
        let error = false
        if (toast.kind === 'approval') {
          name = toast.employee?.name ?? toast.approval.employeeName
          label = t('status.label.approval')
          detail = approvalLine(toast.approval)
        } else {
          const status = deriveStatus(toast.employee)
          name = toast.employee.name
          label = status.label
          detail = status.detail
          error = status.key === 'error'
        }
        return (
          <div
            key={toast.employeeId}
            className={`${styles.toast} ${styles.attention} ${error ? styles.error : styles.waiting}`}
            role="status"
          >
            <span className={styles.attentionAvatar}>
              <Avatar status={error ? 'error' : 'waiting'} size={40} />
            </span>
            <span className={styles.attentionBody}>
              <span className={styles.attentionTitle}>
                <strong>{name}</strong>
                <span className={styles.attentionLabel}>{label}</span>
              </span>
              <span className={styles.attentionDetail}>{detail}</span>
              <button type="button" className={styles.attentionGo} onClick={() => onOpen(toast.employeeId)}>
                {t('notify.go')} <span aria-hidden="true">→</span>
              </button>
            </span>
            <button
              type="button"
              className={styles.closeButton}
              onClick={() => onClose(toast.employeeId)}
              aria-label={t('notify.later', { name })}
            >
              ×
            </button>
          </div>
        )
      })}
    </div>
  )
}
