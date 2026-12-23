import { useEffect, useState, type FormEvent } from 'react'
import Modal from '../../components/modal/modal'
import Button from '../../components/button/button'
import { api, extractErrorMessage } from '../../apiClient'
import { currentLang, useI18n } from '../../i18n'
import styles from './manage.module.css'

// the backend's limits
const maxName = 40
const maxTitle = 40
const maxInstructionsBytes = 64 * 1024

const encoder = new TextEncoder()

function formatKB(bytes: number): string {
  const digits = bytes < 10 * 1024 ? 1 : 0
  const value = new Intl.NumberFormat(currentLang(), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(bytes / 1024)
  return `${value} KB`
}

interface ProfileDialogProps {
  id: string
  running: boolean
  onClose: () => void
  // saved: refresh the office, toast
  onSaved: (name: string) => void
  // "現在重新啟動" after saving while at work
  onRestart: () => void
  onError: (message: string) => void
}

// "編輯員工資料": name and title (in the office's DB) and the job
// description, the employee's own CLAUDE.md. Mount it only while open.
export default function ProfileDialog({ id, running, onClose, onSaved, onRestart, onError }: ProfileDialogProps) {
  const { t } = useI18n()
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [title, setTitle] = useState('')
  const [instructions, setInstructions] = useState('')
  const [saving, setSaving] = useState(false)
  // saved while at work: offer the restart that makes CLAUDE.md count
  const [savedWhileRunning, setSavedWhileRunning] = useState(false)

  useEffect(() => {
    let cancelled = false
    api.getProfile(id)
      .then((response) => {
        if (cancelled) return
        setName(response.data.name)
        setTitle(response.data.title ?? '')
        setInstructions(response.data.instructions ?? '')
        setLoaded(true)
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(extractErrorMessage(error, t('seat.loadFailed')))
      })
    return () => {
      cancelled = true
    }
  }, [id, t])

  const nameTrimmed = name.trim()
  const bytes = encoder.encode(instructions).length
  const tooLong = bytes > maxInstructionsBytes
  const canSave = loaded && !saving && nameTrimmed !== '' && !tooLong
  const [hintBefore, hintAfter = ''] = t('seat.edit.instructionsHint').split('{path}')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSave) return
    setSaving(true)
    try {
      const response = await api.updateProfile(id, { name: nameTrimmed, title: title.trim(), instructions })
      onSaved(response.data.name)
      if (running) {
        setSavedWhileRunning(true)
      } else {
        onClose()
      }
    } catch (error: unknown) {
      onError(extractErrorMessage(error, t('seat.edit.saveFailed')))
    } finally {
      setSaving(false)
    }
  }

  if (savedWhileRunning) {
    return (
      <Modal isOpen onClose={onClose} title={t('seat.edit.saved')} kicker="claufice://profile" showFooter={false}>
        <div className={styles.saved}>
          <p className={styles.savedLead}>
            <span className={styles.okMark} aria-hidden="true">✓</span>
            {t('seat.edit.savedLead')}
          </p>
          <p className={styles.text}>
            {t('seat.edit.savedText')}
          </p>
          <div className={styles.dialogActions}>
            <Button variant="secondary" onClick={onClose}>{t('seat.edit.later')}</Button>
            <Button
              onClick={() => {
                onRestart()
                onClose()
              }}
            >
              {t('seat.edit.restartNow')}
            </Button>
          </div>
        </div>
      </Modal>
    )
  }

  return (
    <Modal isOpen onClose={onClose} title={t('seat.edit.title')} kicker="claufice://profile" showFooter={false} width="lg">
      {loadError ? (
        <div className={styles.form}>
          <p className={styles.errorText} role="alert">{loadError}</p>
          <div className={styles.dialogActions}>
            <Button variant="secondary" onClick={onClose}>{t('common.close')}</Button>
          </div>
        </div>
      ) : (
        <form className={styles.form} onSubmit={handleSubmit} aria-busy={!loaded}>
          <div className={styles.row}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="profile-name">{t('seat.field.name')}</label>
              <input
                id="profile-name"
                className={styles.input}
                value={name}
                maxLength={maxName}
                autoComplete="off"
                disabled={!loaded}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="profile-title">
                {t('seat.field.title')} <span className={styles.optional}>{t('seat.edit.optional')}</span>
              </label>
              <input
                id="profile-title"
                className={styles.input}
                value={title}
                maxLength={maxTitle}
                placeholder={t('seat.edit.titlePlaceholder')}
                autoComplete="off"
                disabled={!loaded}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
          </div>

          <div className={styles.field}>
            <div className={styles.labelRow}>
              <label className={styles.label} htmlFor="profile-instructions">{t('seat.edit.instructions')}</label>
              <code className={styles.fileTag}>~/office/{id}/CLAUDE.md</code>
            </div>
            <textarea
              id="profile-instructions"
              className={`${styles.input} ${styles.textarea} ${tooLong ? styles.inputInvalid : ''}`}
              value={loaded ? instructions : ''}
              placeholder={loaded
                ? t('seat.edit.instructionsPlaceholder')
                : t('seat.manage.loading')}
              spellCheck={false}
              disabled={!loaded}
              aria-invalid={tooLong}
              aria-describedby="profile-instructions-hint"
              onChange={(event) => setInstructions(event.target.value)}
            />
            <div id="profile-instructions-hint" className={styles.hintRow}>
              <span className={styles.hint}>
                {hintBefore}<code>~/office/{id}/CLAUDE.md</code>{hintAfter}
              </span>
              <span className={`${styles.counter} ${tooLong ? styles.counterOver : ''}`}>
                {formatKB(bytes)} / 64 KB
              </span>
            </div>
          </div>

          <div className={styles.dialogActions}>
            <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={!canSave}>
              {saving ? t('seat.edit.saving') : t('common.save')}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
