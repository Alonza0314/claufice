import Modal from '../../components/modal/modal'
import Button from '../../components/button/button'
import styles from './manage.module.css'

interface EndShellDialogProps {
  id: string
  shell: number
  ending: boolean
  onConfirm: () => void
  onClose: () => void
}

// The × of a shell tab: kills that shell (and whatever runs in it); claude
// and the other shells are not touched.
export default function EndShellDialog({ id, shell, ending, onConfirm, onClose }: EndShellDialogProps) {
  return (
    <Modal
      isOpen
      onClose={ending ? () => {} : onClose}
      title={`結束 Shell ${shell}？`}
      kicker={`shell://${id}/${shell}`}
      cancelLabel="先不要"
      actions={(
        <Button variant="danger" onClick={onConfirm} disabled={ending}>
          {ending ? '結束中…' : '結束 shell'}
        </Button>
      )}
    >
      <div className={styles.dismiss}>
        <p className={styles.warning} role="alert">
          <span className={styles.warningMark} aria-hidden="true">!</span>
          這個 shell 裡還在跑的指令會一起被結束，畫面也不會保留。
        </p>
        <p className={styles.note}>
          只結束 <code className={styles.monoSmall}>~/office/{id}</code> 的 Shell {shell}，claude 和其他 shell 不受影響。
        </p>
      </div>
    </Modal>
  )
}
