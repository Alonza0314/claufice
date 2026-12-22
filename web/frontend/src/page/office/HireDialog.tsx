import { useState, type FormEvent } from 'react'
import Modal from '../../components/modal/modal'
import Button from '../../components/button/button'
import { PermissionMode } from '../../api'
import { permissionOptions } from '../../lib/employeeFormat'
import styles from './hire-dialog.module.css'

// same rule as the backend: the folder name is also the tmux session name
const folderPattern = /^[a-z0-9][a-z0-9-]{0,39}$/

const modeCodes: Record<PermissionMode, string> = {
  [PermissionMode.Manual]: 'manual',
  [PermissionMode.AcceptEdits]: 'acceptEdits',
  [PermissionMode.Plan]: 'plan',
}

// a folder name from a latin name ("Ada Lovelace" -> "ada-lovelace");
// empty for names without latin letters or digits
function suggestFolder(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 40)
    .replace(/-+$/, '')
}

export interface HireInput {
  name: string
  folder: string
  permissionMode: PermissionMode
}

interface HireDialogProps {
  onClose: () => void
  // creates the employee; resolves when done (it may navigate away)
  onSubmit: (input: HireInput) => Promise<void>
  // why nobody more can start now (office.maxActive reached); '' when they can
  limitReason?: string
}

// The "新增員工" dialog. Mount it only while open, so it starts empty.
export default function HireDialog({ onClose, onSubmit, limitReason = '' }: HireDialogProps) {
  const [name, setName] = useState('')
  const [folder, setFolder] = useState('')
  // once the folder is typed by hand, the name no longer fills it
  const [folderTouched, setFolderTouched] = useState(false)
  const [permissionMode, setPermissionMode] = useState<PermissionMode>(PermissionMode.Manual)
  const [creating, setCreating] = useState(false)

  const nameTrimmed = name.trim()
  const folderValid = folderPattern.test(folder)
  const folderInvalid = folder !== '' && !folderValid

  function handleNameChange(value: string) {
    setName(value)
    if (!folderTouched) setFolder(suggestFolder(value))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!nameTrimmed || !folderValid || creating || limitReason) return
    setCreating(true)
    try {
      await onSubmit({ name: nameTrimmed, folder, permissionMode })
    } finally {
      setCreating(false)
    }
  }

  return (
    <Modal isOpen onClose={onClose} title="新增員工" kicker="claufice://hire" showFooter={false} width="lg">
      <form className={styles.form} onSubmit={handleSubmit}>
        <p className={styles.intro}>
          每位員工是一個在主機上跑的 claude，在自己的資料夾裡工作。建立後會直接打開他的座位。
        </p>

        <div className={styles.field}>
          <label className={styles.label} htmlFor="employee-name">名字</label>
          <input
            id="employee-name"
            className={styles.input}
            value={name}
            maxLength={40}
            placeholder="例如：Ada、前端小幫手"
            autoComplete="off"
            onChange={(event) => handleNameChange(event.target.value)}
            autoFocus
            required
          />
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor="employee-folder">資料夾名稱</label>
          <input
            id="employee-folder"
            className={`${styles.input} ${styles.mono} ${folderInvalid ? styles.inputInvalid : ''} ${folderValid ? styles.inputValid : ''}`}
            value={folder}
            maxLength={40}
            placeholder="ada"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={folderInvalid}
            aria-describedby="employee-folder-hint employee-folder-path"
            onChange={(event) => {
              setFolderTouched(true)
              setFolder(event.target.value)
            }}
            required
          />
          <p id="employee-folder-hint" className={folderInvalid ? styles.hintError : styles.hint}>
            {folderInvalid && <span aria-hidden="true">✕ </span>}
            只能用小寫英文、數字、連字號（第一個字不能是連字號，最多 40 字）
          </p>
          <p id="employee-folder-path" className={styles.path}>
            <span className={styles.pathPrompt} aria-hidden="true">$</span>
            <span className={styles.pathText}>
              ~/office/<span className={folder ? styles.pathFolder : styles.pathPlaceholder}>{folder || '<資料夾>'}</span>
            </span>
            {folderValid && <span className={styles.pathOk}>OK</span>}
          </p>
        </div>

        <fieldset className={styles.fieldset}>
          <legend className={styles.label}>權限</legend>
          <div className={styles.modes}>
            {permissionOptions.map((option) => (
              <label key={option.value} className={styles.mode}>
                <input
                  type="radio"
                  name="permissionMode"
                  value={option.value}
                  checked={permissionMode === option.value}
                  onChange={() => setPermissionMode(option.value)}
                  className={styles.modeInput}
                />
                <span className={styles.modeCode}>{modeCodes[option.value]}</span>
                <span className={styles.modeLabel}>{option.label}</span>
                <span className={styles.modeHint}>{option.hint}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {limitReason && (
          <p className={styles.limit} role="alert">
            <span className={styles.limitMark} aria-hidden="true">!</span>
            {limitReason}，才能建立新員工（建立後會直接上班）。
          </p>
        )}

        <div className={styles.actions}>
          <Button variant="secondary" onClick={onClose}>取消</Button>
          <Button type="submit" disabled={creating || !nameTrimmed || !folderValid || limitReason !== ''}>
            {creating ? '建立中…' : '建立並開始上班'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
