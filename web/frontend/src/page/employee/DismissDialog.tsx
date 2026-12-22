import Modal from '../../components/modal/modal'
import Button from '../../components/button/button'
import Avatar from '../../components/avatar/Avatar'
import type { Employee } from '../../api'
import type { EmployeeStatusInfo } from '../../components/employeeStatus/status'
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
  let warning = ''
  if (status.key === 'working') warning = `他正在工作中（${status.detail}），解僱會直接中斷。`
  else if (status.key === 'waiting') warning = `他在${status.label.startsWith('等你') ? status.label : `等你：${status.label}`}（${status.detail}），解僱後這件事就沒人接手了。`

  return (
    <Modal
      isOpen
      onClose={dismissing ? () => {} : onClose}
      title={`解僱 ${employee.name}？`}
      kicker="claufice://dismiss"
      cancelLabel="先不要"
      actions={(
        <Button variant="danger" onClick={onConfirm} disabled={dismissing}>
          {dismissing ? '解僱中…' : '確認解僱'}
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
            <strong>結束他的 session</strong>
            {employee.running ? '：claude 會先停下手上的工作，再關掉終端機。' : '：他現在沒在上班，不用結束。'}
          </li>
          <li>
            <strong>資料夾搬走，不刪任何檔案</strong>：
            <code className={styles.pathLine}>~/office/{employee.id} → ~/office/.former/{employee.id}-&lt;日期時間&gt;</code>
          </li>
          <li>
            <strong>之後可以重新聘用</strong>：在「離職員工」裡按「重新聘用」，他會帶著原本的資料夾和對話回來。
          </li>
        </ol>
      </div>
    </Modal>
  )
}
