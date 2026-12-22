import type { Employee } from '../../api'
import Avatar from '../../components/avatar/Avatar'
import { isTerminalPrompt, type EmployeeStatusInfo } from '../../components/employeeStatus/status'
import styles from './employee-page.module.css'

// Above the terminal while this employee needs you: what they want and how
// to answer (in the terminal, which gets the focus meanwhile).
export default function AttentionBanner({ employee, status }: { employee: Employee, status: EmployeeStatusInfo }) {
  const error = status.key === 'error'
  let hint = '在下方終端機回覆他'
  if (error && !employee.running) hint = '按「重新上班」接續上一段對話'
  else if (error) hint = '看看終端機裡的錯誤訊息'
  else if (isTerminalPrompt(employee)) hint = '在下方終端機用方向鍵選擇、Enter 確認'

  return (
    <div className={`${styles.banner} ${error ? styles.bannerError : styles.bannerWaiting}`} role="alert">
      <span className={styles.bannerAvatar}>
        <Avatar status={status.key} size={44} />
      </span>
      <div className={styles.bannerText}>
        <p className={styles.bannerTitle}>
          <strong>{employee.name}</strong> {status.label}
        </p>
        <p className={styles.bannerDetail}>{status.detail}</p>
      </div>
      <p className={styles.bannerHint}>
        <span className={styles.bannerArrow} aria-hidden="true">↓</span>
        {hint}
      </p>
    </div>
  )
}
