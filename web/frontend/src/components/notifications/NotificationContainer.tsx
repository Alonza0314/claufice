import ErrorBox from '../errorBox/errorBox'
import SuccessBox from '../successBox/successBox'
import styles from './toast.module.css'

interface NotificationMessage {
  id: string
  message: string
  timestamp: number
}

interface NotificationContainerProps {
  errors: NotificationMessage[]
  successes: NotificationMessage[]
  onClose: (id: string) => void
}

// The toast stack in the top right corner.
export default function NotificationContainer({
  errors,
  successes,
  onClose,
}: NotificationContainerProps) {
  return (
    <div className={styles.stack}>
      <ErrorBox
        errors={errors}
        onClose={onClose}
        duration={5000}
      />
      <SuccessBox
        successes={successes}
        onClose={onClose}
        duration={3000}
      />
    </div>
  )
}
