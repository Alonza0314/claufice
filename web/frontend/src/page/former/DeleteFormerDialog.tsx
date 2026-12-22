import { useState, type FormEvent } from 'react'
import Modal from '../../components/modal/modal'
import Button from '../../components/button/button'
import type { FormerEmployee } from '../../api'
import styles from './former-page.module.css'

interface DeleteFormerDialogProps {
  former: FormerEmployee
  onClose: () => void
  // resolves with an error message to show in the dialog, or null when deleted
  onConfirm: (purgeTranscripts: boolean) => Promise<string | null>
}

// "永久刪除": the folder name must be typed to confirm; claude's own
// conversation records can go too.
export default function DeleteFormerDialog({ former, onClose, onConfirm }: DeleteFormerDialogProps) {
  const [typed, setTyped] = useState('')
  const [purge, setPurge] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const matches = typed === former.employeeId

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!matches || deleting) return
    setDeleting(true)
    setError(null)
    const message = await onConfirm(purge)
    // on success the dialog is gone already
    if (message !== null) {
      setError(message)
      setDeleting(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={deleting ? () => {} : onClose}
      title={`永久刪除 ${former.name}？`}
      kicker="claufice://purge"
      showFooter={false}
    >
      <form className={styles.dialog} onSubmit={handleSubmit}>
        <p className={styles.dialogText}>
          這會刪掉他的資料夾和裡面所有檔案，<strong>無法復原</strong>，之後也不能再重新聘用。
        </p>
        <code className={styles.dialogPath}>
          <span className={styles.dialogPrompt} aria-hidden="true">$</span>
          rm -rf ~/office/.former/{former.id}
        </code>

        <div className={styles.confirmField}>
          <label htmlFor="purge-confirm" className={styles.confirmLabel}>
            輸入資料夾名稱 <code className={styles.confirmName}>{former.employeeId}</code> 確認
          </label>
          <input
            id="purge-confirm"
            className={`${styles.confirmInput} ${matches ? styles.confirmOk : ''}`}
            value={typed}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={former.employeeId}
            onChange={(event) => setTyped(event.target.value)}
            disabled={deleting}
            autoFocus
          />
        </div>

        <label className={styles.check}>
          <input
            type="checkbox"
            checked={purge}
            onChange={(event) => setPurge(event.target.checked)}
            disabled={deleting}
          />
          <span>
            同時刪除 claude 的對話紀錄（<code>~/.claude/projects/…</code>）
            <span className={styles.checkHint}>不勾的話，對話紀錄會留在 claude 自己的資料夾裡。</span>
          </span>
        </label>

        {error && <p className={styles.dialogError} role="alert">{error}</p>}

        <div className={styles.dialogActions}>
          <Button variant="secondary" onClick={onClose} disabled={deleting}>取消</Button>
          <Button type="submit" variant="danger" disabled={!matches || deleting}>
            {deleting ? '刪除中…' : '永久刪除'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
