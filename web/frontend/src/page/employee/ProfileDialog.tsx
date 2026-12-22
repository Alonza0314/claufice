import { useEffect, useState, type FormEvent } from 'react'
import Modal from '../../components/modal/modal'
import Button from '../../components/button/button'
import { api, extractErrorMessage } from '../../apiClient'
import styles from './manage.module.css'

// the backend's limits
const maxName = 40
const maxTitle = 40
const maxInstructionsBytes = 64 * 1024

const encoder = new TextEncoder()

function formatKB(bytes: number): string {
  return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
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
        if (!cancelled) setLoadError(extractErrorMessage(error, '讀不到員工資料'))
      })
    return () => {
      cancelled = true
    }
  }, [id])

  const nameTrimmed = name.trim()
  const bytes = encoder.encode(instructions).length
  const tooLong = bytes > maxInstructionsBytes
  const canSave = loaded && !saving && nameTrimmed !== '' && !tooLong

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
      onError(extractErrorMessage(error, '儲存失敗'))
    } finally {
      setSaving(false)
    }
  }

  if (savedWhileRunning) {
    return (
      <Modal isOpen onClose={onClose} title="已儲存" kicker="claufice://profile" showFooter={false}>
        <div className={styles.saved}>
          <p className={styles.savedLead}>
            <span className={styles.okMark} aria-hidden="true">✓</span>
            名字和職稱已經更新。
          </p>
          <p className={styles.text}>
            職務說明（CLAUDE.md）是 claude 啟動時讀的，他現在還在用舊的。重新啟動會接續同一段對話，不會遺失進度。
          </p>
          <div className={styles.dialogActions}>
            <Button variant="secondary" onClick={onClose}>稍後再說</Button>
            <Button
              onClick={() => {
                onRestart()
                onClose()
              }}
            >
              現在重新啟動
            </Button>
          </div>
        </div>
      </Modal>
    )
  }

  return (
    <Modal isOpen onClose={onClose} title="編輯員工資料" kicker="claufice://profile" showFooter={false} width="lg">
      {loadError ? (
        <div className={styles.form}>
          <p className={styles.errorText} role="alert">{loadError}</p>
          <div className={styles.dialogActions}>
            <Button variant="secondary" onClick={onClose}>關閉</Button>
          </div>
        </div>
      ) : (
        <form className={styles.form} onSubmit={handleSubmit} aria-busy={!loaded}>
          <div className={styles.row}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="profile-name">名字</label>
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
                職稱 <span className={styles.optional}>選填</span>
              </label>
              <input
                id="profile-title"
                className={styles.input}
                value={title}
                maxLength={maxTitle}
                placeholder="例如：前端工程師"
                autoComplete="off"
                disabled={!loaded}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
          </div>

          <div className={styles.field}>
            <div className={styles.labelRow}>
              <label className={styles.label} htmlFor="profile-instructions">職務說明</label>
              <code className={styles.fileTag}>~/office/{id}/CLAUDE.md</code>
            </div>
            <textarea
              id="profile-instructions"
              className={`${styles.input} ${styles.textarea} ${tooLong ? styles.inputInvalid : ''}`}
              value={loaded ? instructions : ''}
              placeholder={loaded
                ? '這是他的 CLAUDE.md：長期的角色、工作規則、要知道的背景。\n例如：\n- 你負責這個專案的前端，用 React + TypeScript\n- 改完先跑 pnpm lint 和 pnpm build\n- 不確定需求時先問我'
                : '讀取中…'}
              spellCheck={false}
              disabled={!loaded}
              aria-invalid={tooLong}
              aria-describedby="profile-instructions-hint"
              onChange={(event) => setInstructions(event.target.value)}
            />
            <div id="profile-instructions-hint" className={styles.hintRow}>
              <span className={styles.hint}>
                職務說明寫在 <code>~/office/{id}/CLAUDE.md</code>，claude 下次啟動時讀取（重新啟動後生效）。留空會刪掉這個檔案。
              </span>
              <span className={`${styles.counter} ${tooLong ? styles.counterOver : ''}`}>
                {formatKB(bytes)} / 64 KB
              </span>
            </div>
          </div>

          <div className={styles.dialogActions}>
            <Button variant="secondary" onClick={onClose}>取消</Button>
            <Button type="submit" disabled={!canSave}>
              {saving ? '儲存中…' : '儲存'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
