import Modal from '../../components/modal/modal'
import Button from '../../components/button/button'
import { useI18n } from '../../i18n'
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
  const { t } = useI18n()
  const [noteBefore, noteAfter = ''] = t('seat.endShell.note', { shell }).split('{path}')
  return (
    <Modal
      isOpen
      onClose={ending ? () => {} : onClose}
      title={t('seat.endShell.title', { shell })}
      kicker={`shell://${id}/${shell}`}
      cancelLabel={t('seat.dismiss.notNow')}
      actions={(
        <Button variant="danger" onClick={onConfirm} disabled={ending}>
          {ending ? t('seat.endShell.ending') : t('seat.endShell.confirm')}
        </Button>
      )}
    >
      <div className={styles.dismiss}>
        <p className={styles.warning} role="alert">
          <span className={styles.warningMark} aria-hidden="true">!</span>
          {t('seat.endShell.warning')}
        </p>
        <p className={styles.note}>
          {noteBefore}<code className={styles.monoSmall}>~/office/{id}</code>{noteAfter}
        </p>
      </div>
    </Modal>
  )
}
