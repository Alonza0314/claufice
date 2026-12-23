import { useState, type FormEvent } from 'react'
import Modal from '../../components/modal/modal'
import Button from '../../components/button/button'
import type { FormerEmployee } from '../../api'
import { useI18n } from '../../i18n'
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
  const { t } = useI18n()
  const [typed, setTyped] = useState('')
  const [purge, setPurge] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const matches = typed === former.employeeId
  const [confirmBefore, confirmAfter = ''] = t('former.purge.confirmLabel').split('{folder}')
  const [purgeBefore, purgeAfter = ''] = t('former.purge.transcripts').split('{path}')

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
      title={t('former.purge.title', { name: former.name })}
      kicker="claufice://purge"
      showFooter={false}
    >
      <form className={styles.dialog} onSubmit={handleSubmit}>
        <p className={styles.dialogText}>
          {t('former.purge.text')}<strong>{t('former.purge.irreversible')}</strong>{t('former.purge.textAfter')}
        </p>
        <code className={styles.dialogPath}>
          <span className={styles.dialogPrompt} aria-hidden="true">$</span>
          rm -rf ~/office/.former/{former.id}
        </code>

        <div className={styles.confirmField}>
          <label htmlFor="purge-confirm" className={styles.confirmLabel}>
            {confirmBefore}<code className={styles.confirmName}>{former.employeeId}</code>{confirmAfter}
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
            {purgeBefore}<code>~/.claude/projects/…</code>{purgeAfter}
            <span className={styles.checkHint}>{t('former.purge.transcriptsHint')}</span>
          </span>
        </label>

        {error && <p className={styles.dialogError} role="alert">{error}</p>}

        <div className={styles.dialogActions}>
          <Button variant="secondary" onClick={onClose} disabled={deleting}>{t('common.cancel')}</Button>
          <Button type="submit" variant="danger" disabled={!matches || deleting}>
            {deleting ? t('former.purge.deleting') : t('former.delete')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
