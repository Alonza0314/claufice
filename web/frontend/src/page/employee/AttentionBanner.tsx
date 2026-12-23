import type { Approval, Employee } from '../../api'
import Avatar from '../../components/avatar/Avatar'
import ApprovalCard from '../../components/approval/ApprovalCard'
import { isTerminalPrompt, type EmployeeStatusInfo } from '../../components/employeeStatus/status'
import { useI18n } from '../../i18n'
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
  const { t } = useI18n()
  const error = status.key === 'error'
  const asking = approvals.length > 0
  let hint = t('seat.banner.hint.reply')
  if (error && !employee.running) hint = t('seat.banner.hint.startAgain')
  else if (error) hint = t('seat.banner.hint.error')
  else if (asking) hint = t('seat.banner.hint.approval')
  else if (isTerminalPrompt(employee)) hint = t('seat.banner.hint.prompt')

  return (
    <section
      className={`${styles.banner} ${error ? styles.bannerError : styles.bannerWaiting}`}
      aria-label={t('seat.banner.label', { name: employee.name })}
    >
      <span className={styles.bannerAvatar}>
        <Avatar status={error ? 'error' : 'waiting'} size={44} />
      </span>
      <div className={styles.bannerText} role="alert">
        <p className={styles.bannerTitle}>
          <strong>{employee.name}</strong> {asking && !error ? t('seat.banner.approval') : status.label}
        </p>
        <p className={styles.bannerDetail}>
          {asking && !error
            ? (approvals.length > 1
                ? t('seat.banner.approvals', { count: approvals.length })
                : t('seat.banner.useTool', { tool: approvals[0].toolName || t('seat.banner.tool') }))
            : status.detail}
        </p>
      </div>
      <p className={styles.bannerHint}>
        <span className={styles.bannerArrow} aria-hidden="true">↓</span>
        {hint}
      </p>
      {onShowClaude && (
        <button type="button" className={styles.bannerSwitch} onClick={onShowClaude}>
          {t('seat.banner.showClaude')}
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
