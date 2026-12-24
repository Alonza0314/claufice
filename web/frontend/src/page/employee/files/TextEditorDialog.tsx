import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import Modal from '../../../components/modal/modal'
import Button from '../../../components/button/button'
import { api, extractErrorMessage } from '../../../apiClient'
import type { WriteTextFileRequest } from '../../../api'
import { useI18n } from '../../../i18n'
import { formatBytes } from '../../../lib/employeeFormat'
import { ConfirmDialog } from './dialogs'
import { baseName, downloadUrl } from './paths'
import Icon from './icons'
import styles from './files.module.css'

// the backend's limit for GET / PUT .../files/text
const maxTextBytes = 1024 * 1024

const encoder = new TextEncoder()

function statusOf(error: unknown): number | undefined {
  return (error as { response?: { status?: number } }).response?.status
}

interface TextEditorDialogProps {
  id: string
  path: string
  // a new file: starts empty, the first save creates it (create: true)
  create?: boolean
  // saved: refresh the list, toast
  onSaved: (path: string, created: boolean) => void
  onError: (message: string) => void
  onClose: () => void
}

type Phase = 'loading' | 'ready' | 'notText' | 'error'

// A text file of the upload area in a big monospace text box.
//
// Keys: Ctrl+S / ⌘S saves. Tab inserts a tab character (it is a code
// editor), so Tab alone does not move the focus out of the text box;
// Shift+Tab still does (it is not taken over), and Esc closes the dialog
// (asking first when there are unsaved changes). The hint under the box
// says so.
//
// The file may change meanwhile (claude edits it too): the save carries
// the version read, and a 409 offers 「重新載入」 or 「仍要儲存」.
export default function TextEditorDialog({ id, path, create = false, onSaved, onError, onClose }: TextEditorDialogProps) {
  const { t } = useI18n()
  const hintId = useId()
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const [phase, setPhase] = useState<Phase>(create ? 'ready' : 'loading')
  const [loadError, setLoadError] = useState('')
  const [content, setContent] = useState('')
  const [original, setOriginal] = useState('')
  const [version, setVersion] = useState<string | undefined>(undefined)
  // not saved yet: the first save creates the file
  const [isNew, setIsNew] = useState(create)
  const [saving, setSaving] = useState(false)
  // the save was refused: the file changed since it was read
  const [conflict, setConflict] = useState(false)
  const [confirm, setConfirm] = useState<'close' | 'reload' | null>(null)
  // bumped to read the file again
  const [loads, setLoads] = useState(0)

  useEffect(() => {
    if (create && loads === 0) return
    let cancelled = false
    api.readTextFile(id, path)
      .then((response) => {
        if (cancelled) return
        setContent(response.data.content)
        setOriginal(response.data.content)
        setVersion(response.data.version)
        setIsNew(false)
        setConflict(false)
        setPhase('ready')
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setLoadError(extractErrorMessage(error, t('files.editor.loadFailed')))
        setPhase(statusOf(error) === 415 ? 'notText' : 'error')
      })
    return () => {
      cancelled = true
    }
  }, [id, path, create, loads, t])

  // focus the text once it is there
  useEffect(() => {
    if (phase === 'ready') areaRef.current?.focus()
  }, [phase])

  const bytes = useMemo(() => encoder.encode(content).length, [content])
  const lines = useMemo(() => content.split('\n').length, [content])
  const dirty = content !== original
  const tooLarge = bytes > maxTextBytes
  // 仍要儲存 sends even an unchanged text
  const savable = phase === 'ready' && !saving && !tooLarge
  const canSave = savable && (dirty || isNew)
  const name = baseName(path)

  async function save(force = false) {
    if (force ? !savable : !canSave) return
    const sent = content
    const request: WriteTextFileRequest = { path, content: sent }
    if (isNew) request.create = true
    else if (!force && version) request.version = version
    setSaving(true)
    try {
      const response = await api.writeTextFile(id, request)
      setOriginal(response.data.content ?? sent)
      setVersion(response.data.version)
      setConflict(false)
      setIsNew(false)
      onSaved(path, isNew)
    } catch (error: unknown) {
      if (statusOf(error) === 409 && !isNew) {
        setConflict(true)
      } else {
        onError(extractErrorMessage(error, t('files.editor.saveFailed')))
      }
    } finally {
      setSaving(false)
    }
  }

  function reload() {
    setConfirm(null)
    setPhase('loading')
    setLoads((count) => count + 1)
  }

  function requestReload() {
    if (dirty) setConfirm('reload')
    else reload()
  }

  function requestClose() {
    if (saving) return
    if (dirty && phase === 'ready') setConfirm('close')
    else onClose()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
      // never the browser's "save page"
      event.preventDefault()
      void save()
    }
  }

  // Tab types a tab; Shift+Tab is left to the browser (focus moves back)
  function handleAreaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return
    event.preventDefault()
    const area = event.currentTarget
    // execCommand keeps the browser's undo history; the fallback does not
    if (document.execCommand?.('insertText', false, '\t')) return
    const { selectionStart, selectionEnd, value } = area
    const next = `${value.slice(0, selectionStart)}\t${value.slice(selectionEnd)}`
    setContent(next)
    requestAnimationFrame(() => {
      area.selectionStart = selectionStart + 1
      area.selectionEnd = selectionStart + 1
    })
  }

  let stateLabel = t('files.editor.state.saved')
  if (saving) stateLabel = t('files.editor.state.saving')
  else if (isNew) stateLabel = t('files.editor.state.new')
  else if (dirty) stateLabel = t('files.editor.state.dirty')

  return (
    <>
      <Modal
        isOpen
        onClose={confirm ? () => {} : requestClose}
        title={dirty ? `${name} •` : name}
        kicker={`upload://${isNew ? 'new' : 'edit'}`}
        showFooter={false}
        width="xl"
      >
        <div className={styles.editor} onKeyDown={handleKeyDown}>
          <div className={styles.editorPath}>
            <code>upload/{path}</code>
          </div>

          {phase === 'loading' && (
            <div className={styles.editorMessage} aria-busy="true">
              <span className={styles.spinner} aria-hidden="true" />
              {t('files.editor.loading')}
            </div>
          )}

          {phase === 'notText' && (
            <div className={styles.editorMessage} role="alert">
              <p className={styles.editorMessageTitle}>{t('files.editor.notText')}</p>
              <p className={styles.dialogNote}>{loadError}</p>
              <a className={styles.linkButton} href={downloadUrl(id, path)} download={name}>
                <Icon name="download" />
                {t('files.editor.downloadInstead')}
              </a>
            </div>
          )}

          {phase === 'error' && (
            <div className={styles.editorMessage} role="alert">
              <p className={styles.editorMessageTitle}>{loadError}</p>
              <Button variant="secondary" onClick={reload}>{t('common.retry')}</Button>
            </div>
          )}

          {phase === 'ready' && (
            <>
              {conflict && (
                <div className={styles.conflictBar} role="alert">
                  <span className={styles.warningMark} aria-hidden="true">!</span>
                  <span className={styles.conflictText}>{t('files.editor.conflict')}</span>
                  <span className={styles.conflictActions}>
                    <Button variant="secondary" onClick={requestReload} disabled={saving}>{t('files.editor.reload')}</Button>
                    <Button variant="danger" onClick={() => void save(true)} disabled={saving || tooLarge}>{t('files.editor.saveAnyway')}</Button>
                  </span>
                </div>
              )}
              <textarea
                ref={areaRef}
                className={styles.editorArea}
                value={content}
                onChange={(event) => setContent(event.target.value)}
                onKeyDown={handleAreaKeyDown}
                spellCheck={false}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                wrap="off"
                aria-label={t('files.editor.label', { name })}
                aria-describedby={hintId}
                aria-invalid={tooLarge}
                aria-keyshortcuts="Control+S Meta+S"
              />
              <div className={styles.editorStatus}>
                <span className={`${styles.editorState} ${dirty || isNew ? styles.editorStateDirty : ''}`}>
                  <i aria-hidden="true" />
                  {stateLabel}
                </span>
                <span>{t('files.editor.lines', { count: lines })}</span>
                <span className={tooLarge ? styles.editorOver : ''}>
                  {formatBytes(bytes)} / 1 MiB
                </span>
                <span>UTF-8</span>
              </div>
            </>
          )}

          <div className={styles.editorFooter}>
            <p id={hintId} className={styles.editorHint}>
              {tooLarge ? <span className={styles.fieldError}>{t('files.editor.tooLarge')}</span> : t('files.editor.keys')}
            </p>
            <div className={styles.dialogActions}>
              <Button variant="secondary" onClick={requestClose} disabled={saving}>{t('common.close')}</Button>
              {phase === 'ready' && (
                <Button onClick={() => void save()} disabled={!canSave}>
                  {saving ? t('files.editor.saving') : t('common.save')}
                </Button>
              )}
            </div>
          </div>
        </div>
      </Modal>

      {confirm === 'close' && (
        <ConfirmDialog
          title={t('files.editor.discardTitle')}
          kicker="upload://edit"
          confirmLabel={t('files.editor.discard')}
          cancelLabel={t('files.editor.keepEditing')}
          danger
          onConfirm={onClose}
          onClose={() => setConfirm(null)}
        >
          <p className={styles.dialogNote}>{t('files.editor.discardText', { name })}</p>
        </ConfirmDialog>
      )}

      {confirm === 'reload' && (
        <ConfirmDialog
          title={t('files.editor.reloadTitle')}
          kicker="upload://edit"
          confirmLabel={t('files.editor.reload')}
          cancelLabel={t('files.editor.keepEditing')}
          danger
          onConfirm={reload}
          onClose={() => setConfirm(null)}
        >
          <p className={styles.dialogNote}>{t('files.editor.reloadText')}</p>
        </ConfirmDialog>
      )}
    </>
  )
}
