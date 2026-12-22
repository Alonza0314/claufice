import { useEffect } from 'react'
import styles from '../notifications/toast.module.css'

interface ErrorMessage {
  id: string
  message: string
  timestamp: number
}

interface ErrorBoxProps {
  errors: ErrorMessage[]
  onClose: (id: string) => void
  duration?: number
}

function SingleError({
  error,
  onClose,
  duration,
}: {
  error: ErrorMessage
  onClose: (id: string) => void
  duration: number
}) {
  useEffect(() => {
    const timer = setTimeout(() => {
      onClose(error.id)
    }, duration)
    return () => clearTimeout(timer)
  }, [error.id, duration, onClose])

  return (
    <div className={`${styles.toast} ${styles.error}`} role="alert">
      <span className={styles.tag}><span className={styles.dot} aria-hidden="true" />ERR</span>
      <span className={styles.message}>{error.message}</span>
      <button
        type="button"
        className={styles.closeButton}
        onClick={() => onClose(error.id)}
        aria-label="關閉錯誤訊息"
      >
        ×
      </button>
      <span className={styles.timer} style={{ animationDuration: `${duration}ms` }} aria-hidden="true" />
    </div>
  )
}

// Error toasts; place inside NotificationContainer (it positions the stack).
export default function ErrorBox({ errors, onClose, duration = 5000 }: ErrorBoxProps) {
  return (
    <div className={styles.group}>
      {errors.map((error) => (
        <SingleError
          key={error.id}
          error={error}
          onClose={onClose}
          duration={duration}
        />
      ))}
    </div>
  )
}
