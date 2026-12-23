import type { Approval, Employee } from '../../api'
import Avatar from '../../components/avatar/Avatar'
import ApprovalCard from '../../components/approval/ApprovalCard'
import { isTerminalPrompt, type EmployeeStatusInfo } from '../../components/employeeStatus/status'
import styles from './employee-page.module.css'

interface AttentionBannerProps {
  employee: Employee
  status: EmployeeStatusInfo
  // this employee's pending approvals (快速批准), oldest first
  approvals: Approval[]
  // set while the Shell tab is on screen: the terminal to answer in is the
  // Claude tab, which this switches to
  onShowClaude?: () => void
}

// Above the terminal while this employee needs you: what they want and how
// to answer (in the terminal, which gets the focus meanwhile). A pending
// approval can be answered right here as well; the terminal shows the same
// dialog, and whichever answers first wins.
export default function AttentionBanner({ employee, status, approvals, onShowClaude }: AttentionBannerProps) {
  const error = status.key === 'error'
  const asking = approvals.length > 0
  let hint = '在下方終端機回覆他'
  if (error && !employee.running) hint = '按「重新上班」接續上一段對話'
  else if (error) hint = '看看終端機裡的錯誤訊息'
  else if (asking) hint = '在這裡允許或拒絕，或在下方終端機回答'
  else if (isTerminalPrompt(employee)) hint = '在下方終端機用方向鍵選擇、Enter 確認'

  return (
    <section
      className={`${styles.banner} ${error ? styles.bannerError : styles.bannerWaiting}`}
      aria-label={`${employee.name} 需要你處理`}
    >
      <span className={styles.bannerAvatar}>
        <Avatar status={error ? 'error' : 'waiting'} size={44} />
      </span>
      <div className={styles.bannerText} role="alert">
        <p className={styles.bannerTitle}>
          <strong>{employee.name}</strong> {asking && !error ? '等你批准' : status.label}
        </p>
        <p className={styles.bannerDetail}>
          {asking && !error
            ? (approvals.length > 1 ? `有 ${approvals.length} 個動作要你批准` : `要使用 ${approvals[0].toolName || '工具'}`)
            : status.detail}
        </p>
      </div>
      <p className={styles.bannerHint}>
        <span className={styles.bannerArrow} aria-hidden="true">↓</span>
        {hint}
      </p>
      {onShowClaude && (
        <button type="button" className={styles.bannerSwitch} onClick={onShowClaude}>
          切到 Claude 分頁
        </button>
      )}
      {asking && (
        <div className={styles.bannerApprovals}>
          {approvals.map((approval) => (
            <ApprovalCard key={approval.id} approval={approval} employee={employee} showEmployee={false} />
          ))}
        </div>
      )}
    </section>
  )
}
