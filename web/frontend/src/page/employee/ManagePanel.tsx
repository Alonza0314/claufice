import type { ReactNode } from 'react'
import Button from '../../components/button/button'
import type { Employee } from '../../api'
import type { EmployeeStatusInfo } from '../../components/employeeStatus/status'
import { useI18n } from '../../i18n'
import styles from './manage.module.css'

// what the seat is doing right now, one at a time
export type SeatAction = 'start' | 'interrupt' | 'restart' | 'stop' | 'dismiss'

interface ManagePanelProps {
  employee: Employee | null
  status: EmployeeStatusInfo
  busy: SeatAction | null
  startButton: ReactNode
  // why 上班 is off now (office.maxActive reached); '' when it is not
  startBlocked: string
  onInterrupt: () => void
  onRestart: () => void
  onStop: () => void
  onDismiss: () => void
}

// The "管理" card of the seat: interrupt / restart / stop while at work,
// start when not, and the danger zone (dismiss) at the bottom.
export default function ManagePanel({
  employee,
  status,
  busy,
  startButton,
  startBlocked,
  onInterrupt,
  onRestart,
  onStop,
  onDismiss,
}: ManagePanelProps) {
  const { t } = useI18n()
  if (!employee) return <p className={styles.note}>{t('seat.manage.loading')}</p>

  const crashed = !employee.running && status.key === 'error'
  const locked = busy !== null
  const [dangerBefore, dangerAfter = ''] = t('seat.manage.dangerText').split('{path}')

  return (
    <div className={styles.manage}>
      {employee.running ? (
        <div className={styles.actions}>
          <div className={styles.action}>
            <Button variant="secondary" onClick={onInterrupt} disabled={locked}>
              <StopIcon />
              {busy === 'interrupt' ? t('seat.manage.interrupting') : t('seat.manage.interrupt')}
            </Button>
            <p className={styles.actionHint}>{t('seat.manage.interruptHint')}</p>
          </div>
          <div className={styles.actionPair}>
            <Button variant="secondary" onClick={onRestart} disabled={locked}>
              {busy === 'restart' ? t('seat.manage.restarting') : t('seat.manage.restart')}
            </Button>
            <Button variant="secondary" onClick={onStop} disabled={locked}>
              {busy === 'stop' ? t('seat.manage.stopping') : t('seat.manage.stop')}
            </Button>
          </div>
          <p className={styles.actionHint}>
            {busy === 'stop' || busy === 'restart'
              ? t('seat.manage.stoppingHint')
              : t('seat.manage.runningHint')}
          </p>
        </div>
      ) : (
        <div className={styles.actions}>
          <p className={styles.note}>
            {crashed
              ? t('seat.manage.crashed')
              : t('seat.manage.offDuty')}
          </p>
          {startButton}
          {startBlocked && <p className={styles.actionHint} role="note">{t('seat.manage.blocked', { reason: startBlocked })}</p>}
        </div>
      )}

      <div className={styles.danger}>
        <p className={styles.dangerTitle}>{t('seat.manage.danger')}</p>
        <div className={styles.dangerRow}>
          <p className={styles.dangerText}>{dangerBefore}<code>~/office/.former/</code>{dangerAfter}</p>
          <Button variant="danger" onClick={onDismiss} disabled={locked}>
            {busy === 'dismiss' ? t('seat.manage.dismissing') : t('seat.manage.dismiss')}
          </Button>
        </div>
      </div>
    </div>
  )
}

function StopIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
    </svg>
  )
}
