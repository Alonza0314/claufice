import type { ReactNode } from 'react'
import Button from '../../components/button/button'
import type { Employee } from '../../api'
import type { EmployeeStatusInfo } from '../../components/employeeStatus/status'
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
  if (!employee) return <p className={styles.note}>讀取中…</p>

  const crashed = !employee.running && status.key === 'error'
  const locked = busy !== null

  return (
    <div className={styles.manage}>
      {employee.running ? (
        <div className={styles.actions}>
          <div className={styles.action}>
            <Button variant="secondary" onClick={onInterrupt} disabled={locked}>
              <StopIcon />
              {busy === 'interrupt' ? '中斷中…' : '中斷目前工作'}
            </Button>
            <p className={styles.actionHint}>送出 Esc，員工會停下目前的工作</p>
          </div>
          <div className={styles.actionPair}>
            <Button variant="secondary" onClick={onRestart} disabled={locked}>
              {busy === 'restart' ? '重新啟動中…' : '重新啟動'}
            </Button>
            <Button variant="secondary" onClick={onStop} disabled={locked}>
              {busy === 'stop' ? '下班中…' : '下班'}
            </Button>
          </div>
          <p className={styles.actionHint}>
            {busy === 'stop' || busy === 'restart'
              ? '正在請 claude 收工，最多約 6 秒…'
              : '重新啟動會接續同一段對話；下班會結束 session，之後按「上班」接續。'}
          </p>
        </div>
      ) : (
        <div className={styles.actions}>
          <p className={styles.note}>
            {crashed
              ? 'claude 沒有正常下班就結束了。重新上班會在 tmux 裡開啟 claude，接續上一段對話。'
              : '他現在下班了。上班後會在 tmux 裡開啟 claude，接著上一次的工作階段。'}
          </p>
          {startButton}
          {startBlocked && <p className={styles.actionHint} role="note">{startBlocked}。</p>}
        </div>
      )}

      <div className={styles.danger}>
        <p className={styles.dangerTitle}>危險區</p>
        <div className={styles.dangerRow}>
          <p className={styles.dangerText}>解僱會結束他的 session，把資料夾移到 <code>~/office/.former/</code>，之後還能重新聘用。</p>
          <Button variant="danger" onClick={onDismiss} disabled={locked}>
            {busy === 'dismiss' ? '解僱中…' : '解僱'}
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
