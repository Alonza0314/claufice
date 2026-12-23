import Modal from '../../components/modal/modal'
import Button from '../../components/button/button'
import Avatar from '../../components/avatar/Avatar'
import type { Employee } from '../../api'
import type { EmployeeStatusInfo } from '../../components/employeeStatus/status'
import { useI18n } from '../../i18n'
import styles from './manage.module.css'

interface DismissDialogProps {
  employee: Employee
  status: EmployeeStatusInfo
  dismissing: boolean
  onConfirm: () => void
  onClose: () => void
}

// "解僱": what happens (the session ends, the folder moves to .former, they
// can come back), with a warning while they are busy or waiting for you.
export default function DismissDialog({ employee, status, dismissing, onConfirm, onClose }: DismissDialogProps) {
  const { t } = useI18n()
  let warning = ''
  if (status.key === 'working') {
    warning = t('seat.dismiss.working', { detail: status.detail })
  } else if (status.key === 'waiting') {
    warning = t('seat.dismiss.waiting', { status: status.label, detail: status.detail })
  }

  return (
    <Modal
      isOpen
      onClose={dismissing ? () => {} : onClose}
      title={t('seat.dismiss.title', { name: employee.name })}
      kicker="claufice://dismiss"
      cancelLabel={t('seat.dismiss.notNow')}
      actions={(
        <Button variant="danger" onClick={onConfirm} disabled={dismissing}>
          {dismissing ? t('seat.manage.dismissing') : t('seat.dismiss.confirm')}
        </Button>
      )}
    >
      <div className={styles.dismiss}>
        <div className={styles.dismissWho}>
          <Avatar status={status.key} size={48} />
          <div>
            <p className={styles.dismissName}>
              {employee.name}
              {employee.title && <span className={styles.dismissRole}>{employee.title}</span>}
            </p>
            <code className={styles.monoSmall}>~/office/{employee.id}</code>
          </div>
        </div>

        {warning && (
          <p className={styles.warning} role="alert">
            <span className={styles.warningMark} aria-hidden="true">!</span>
            {warning}
          </p>
        )}

        <ol className={styles.steps}>
          <li>
            <strong>{t('seat.dismiss.step1')}</strong>
            {employee.running ? t('seat.dismiss.step1Running') : t('seat.dismiss.step1Off')}
          </li>
          <li>
            <strong>{t('seat.dismiss.step2')}</strong>{t('seat.dismiss.step2Sep')}
            <code className={styles.pathLine}>~/office/{employee.id} → ~/office/.former/{employee.id}-{t('seat.dismiss.dateTime')}</code>
          </li>
          <li>
            <strong>{t('seat.dismiss.step3')}</strong>{t('seat.dismiss.step3Text')}
          </li>
        </ol>
      </div>
    </Modal>
  )
}
