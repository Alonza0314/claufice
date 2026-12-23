import { useEffect } from 'react'
import { useI18n } from '../../i18n'
import styles from '../notifications/toast.module.css'

interface SuccessMessage {
  id: string
  message: string
  timestamp: number
}

interface SuccessBoxProps {
  successes: SuccessMessage[]
  onClose: (id: string) => void
  duration?: number
}

function SingleSuccess({
  success,
  onClose,
  duration,
}: {
  success: SuccessMessage
  onClose: (id: string) => void
  duration: number
}) {
  const { t } = useI18n()
  useEffect(() => {
    const timer = setTimeout(() => {
      onClose(success.id)
    }, duration)
    return () => clearTimeout(timer)
  }, [success.id, duration, onClose])

  return (
    <div className={`${styles.toast} ${styles.success}`} role="status">
      <span className={styles.tag}><span className={styles.dot} aria-hidden="true" />OK</span>
      <span className={styles.message}>{success.message}</span>
      <button
        type="button"
        className={styles.closeButton}
        onClick={() => onClose(success.id)}
        aria-label={t('components.closeMessage')}
      >
        ×
      </button>
      <span className={styles.timer} style={{ animationDuration: `${duration}ms` }} aria-hidden="true" />
    </div>
  )
}

// Success toasts; place inside NotificationContainer (it positions the stack).
export default function SuccessBox({ successes, onClose, duration = 3000 }: SuccessBoxProps) {
  return (
    <div className={styles.group}>
      {successes.map((success) => (
        <SingleSuccess
          key={success.id}
          success={success}
          onClose={onClose}
          duration={duration}
        />
      ))}
    </div>
  )
}
