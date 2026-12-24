import { useId, useState, type FormEvent, type ReactNode } from 'react'
import Modal from '../../../components/modal/modal'
import Button from '../../../components/button/button'
import type { FileEntry } from '../../../api'
import { useI18n, type MessageKey } from '../../../i18n'
import styles from './files.module.css'

// The small dialogs of the files panel. Each is mounted only while open.

interface PromptDialogProps {
  title: string
  kicker: string
  label: string
  // a line under the field, e.g. where the result goes
  hint?: ReactNode
  initial?: string
  placeholder?: string
  submitLabel: string
  busy?: boolean
  // what is wrong with the value (shown under the field), or null
  validate: (value: string) => MessageKey | null
  // the value as typed; `validate` passed
  onSubmit: (value: string) => void
  onClose: () => void
}

// One text field: a new folder's or text file's name, or a new path
// (改名 / 搬移). Enter submits.
export function PromptDialog({
  title, kicker, label, hint, initial = '', placeholder, submitLabel, busy = false, validate, onSubmit, onClose,
}: PromptDialogProps) {
  const { t } = useI18n()
  const fieldId = useId()
  const [value, setValue] = useState(initial)
  // the problem is shown once the user typed or tried to submit
  const [touched, setTouched] = useState(false)
  const problem = validate(value)
  const unchanged = initial !== '' && value === initial

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setTouched(true)
    if (problem || unchanged || busy) return
    onSubmit(value)
  }

  return (
    <Modal isOpen onClose={busy ? () => {} : onClose} title={title} kicker={kicker} showFooter={false}>
      <form className={styles.dialogForm} onSubmit={handleSubmit}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor={fieldId}>{label}</label>
          <input
            id={fieldId}
            className={`${styles.input} ${touched && problem ? styles.inputInvalid : ''}`}
            value={value}
            placeholder={placeholder}
            autoComplete="off"
            spellCheck={false}
            autoFocus
            onFocus={(event) => {
              // select the name, not the folders before it or the extension
              const input = event.currentTarget
              const start = input.value.lastIndexOf('/') + 1
              const dot = input.value.lastIndexOf('.')
              input.setSelectionRange(start, dot > start ? dot : input.value.length)
            }}
            aria-invalid={touched && problem !== null}
            aria-describedby={`${fieldId}-hint`}
            onChange={(event) => {
              setValue(event.target.value)
              setTouched(true)
            }}
          />
          <div id={`${fieldId}-hint`} className={styles.fieldHint}>
            {touched && problem ? <span className={styles.fieldError}>{t(problem)}</span> : hint}
          </div>
        </div>
        <div className={styles.dialogActions}>
          <Button variant="secondary" onClick={onClose} disabled={busy}>{t('common.cancel')}</Button>
          <Button type="submit" disabled={busy || unchanged || (touched && problem !== null)}>
            {busy ? t('files.working') : submitLabel}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

interface ConfirmDialogProps {
  title: string
  kicker: string
  children: ReactNode
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
  busy?: boolean
  onConfirm: () => void
  onClose: () => void
}

// A yes / no question; the confirm button is red when `danger`.
export function ConfirmDialog({
  title, kicker, children, confirmLabel, cancelLabel, danger = false, busy = false, onConfirm, onClose,
}: ConfirmDialogProps) {
  const { t } = useI18n()
  return (
    <Modal
      isOpen
      onClose={busy ? () => {} : onClose}
      title={title}
      kicker={kicker}
      cancelLabel={cancelLabel}
      actions={(
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy}>
          {busy ? t('files.working') : confirmLabel}
        </Button>
      )}
    >
      <div className={styles.dialogBody}>{children}</div>
    </Modal>
  )
}

interface DeleteDialogProps {
  entry: FileEntry
  busy: boolean
  onConfirm: () => void
  onClose: () => void
}

// 刪除: a folder goes with everything in it
export function DeleteDialog({ entry, busy, onConfirm, onClose }: DeleteDialogProps) {
  const { t } = useI18n()
  const folder = entry.type === 'dir'
  return (
    <ConfirmDialog
      title={folder ? t('files.delete.titleFolder') : t('files.delete.title')}
      kicker="upload://rm"
      confirmLabel={t('files.delete.confirm')}
      cancelLabel={t('files.delete.keep')}
      danger
      busy={busy}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      <p className={styles.pathLine}><code>upload/{entry.path}{folder ? '/' : ''}</code></p>
      <p className={styles.warning} role="alert">
        <span className={styles.warningMark} aria-hidden="true">!</span>
        {folder ? t('files.delete.warningFolder') : t('files.delete.warning')}
      </p>
    </ConfirmDialog>
  )
}

interface ConflictDialogProps {
  // files that exist already (an upload replaces them only when asked)
  existing: string[]
  // paths nothing can be written to (a folder there, a parent is a file)
  blocked: string[]
  // how many files are not in either list
  others: number
  onOverwrite: () => void
  onSkip: () => void
  onClose: () => void
}

function PathList({ paths, label }: { paths: string[], label: string }) {
  return (
    <ul className={styles.pathList} aria-label={label}>
      {paths.map((path) => (
        <li key={path}><code>{path}</code></li>
      ))}
    </ul>
  )
}

// Before an upload: some files are there already, or cannot be put there.
// 全部覆蓋 / 略過這些 / 取消; the blocked ones are skipped either way.
export function ConflictDialog({ existing, blocked, others, onOverwrite, onSkip, onClose }: ConflictDialogProps) {
  const { t } = useI18n()
  const hasExisting = existing.length > 0
  return (
    <Modal
      isOpen
      onClose={onClose}
      title={hasExisting ? t('files.conflict.title') : t('files.conflict.blockedTitle')}
      kicker="upload://check"
      width="lg"
      actions={hasExisting ? (
        <>
          <Button variant="secondary" onClick={onSkip}>{t('files.conflict.skip')}</Button>
          <Button onClick={onOverwrite}>{t('files.conflict.overwrite')}</Button>
        </>
      ) : (
        <Button onClick={onSkip} disabled={others === 0}>{t('files.conflict.continue')}</Button>
      )}
    >
      <div className={styles.dialogBody}>
        {hasExisting && (
          <section className={styles.conflictGroup}>
            <h3 className={styles.conflictTitle}>{t('files.conflict.existing', { count: existing.length })}</h3>
            <PathList paths={existing} label={t('files.conflict.existingList')} />
          </section>
        )}
        {blocked.length > 0 && (
          <section className={styles.conflictGroup}>
            <h3 className={styles.conflictTitle}>{t('files.conflict.blocked', { count: blocked.length })}</h3>
            <p className={styles.dialogNote}>{t('files.conflict.blockedNote')}</p>
            <PathList paths={blocked} label={t('files.conflict.blockedList')} />
          </section>
        )}
        {others > 0 && (
          <p className={styles.dialogNote}>
            {hasExisting
              ? t('files.conflict.others', { count: others })
              : t('files.conflict.othersOnly', { count: others })}
          </p>
        )}
      </div>
    </Modal>
  )
}
