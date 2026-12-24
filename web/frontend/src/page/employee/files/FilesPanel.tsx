import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { api, extractErrorMessage } from '../../../apiClient'
import type { FileEntry, FileList as FileListing } from '../../../api'
import { useI18n } from '../../../i18n'
import { formatBytes } from '../../../lib/employeeFormat'
import { fromDrop, fromInput, hasFiles, type Picked } from './collect'
import { runUpload, type UploadJob, type UploadOutcome, type UploadProgress } from './upload'
import { cleanPath, downloadUrl, formatModified, joinPath, nameProblem, parentPath, pathProblem } from './paths'
import { ConflictDialog, DeleteDialog, PromptDialog } from './dialogs'
import TextEditorDialog from './TextEditorDialog'
import Icon, { type IconName } from './icons'
import styles from './files.module.css'

// the backend takes at most this many paths per POST .../files/check
const maxCheckPaths = 10000

interface FilesPanelProps {
  id: string
  // the 「檔案」 tab is on screen: the list is read again each time it is
  // shown (claude may have changed the files meanwhile)
  visible: boolean
  onError: (message: string) => void
  onSuccess: (message: string) => void
}

// an upload waiting for the answer to 「全部覆蓋 / 略過這些」
interface PendingUpload {
  jobs: UploadJob[]
  folders: string[]
  existing: string[]
  blocked: string[]
  // read errors while gathering a dropped folder
  unreadable: number
}

type Editing = { path: string, create: boolean }

function entryIcon(entry: FileEntry): IconName {
  if (entry.type === 'dir') return 'folder'
  if (entry.type === 'link') return 'link'
  return 'file'
}

// The 「檔案」 tab: the employee's upload/ folder (~/office/<id>/upload),
// which claude reads as upload/… in its own folder. Browse, upload files
// and folders (pick or drop), make folders and text files, edit text,
// download, rename or move, delete. Works whether the employee is at work
// or not.
export default function FilesPanel({ id, visible, onError, onSuccess }: FilesPanelProps) {
  const { t } = useI18n()
  const [dir, setDir] = useState('')
  const [listing, setListing] = useState<FileListing | null>(null)
  const [listError, setListError] = useState<{ key: string, message: string } | null>(null)
  // bumped to read the list again; `doneKey` is the dir and count read last
  const [reloads, setReloads] = useState(0)
  const [doneKey, setDoneKey] = useState('')
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)
  const [gathering, setGathering] = useState(false)
  const [progress, setProgress] = useState<UploadProgress | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [pending, setPending] = useState<PendingUpload | null>(null)
  const [prompt, setPrompt] = useState<'folder' | 'file' | null>(null)
  const [moveTarget, setMoveTarget] = useState<FileEntry | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<FileEntry | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)

  const key = `${dir}\n${reloads}`
  useEffect(() => {
    if (!visible) return
    let cancelled = false
    api.listFiles(id, dir || undefined)
      .then((response) => {
        if (cancelled) return
        setListing(response.data)
        setListError(null)
        setDoneKey(key)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setListError({ key: dir, message: extractErrorMessage(error, t('files.loadFailed')) })
        setDoneKey(key)
      })
    return () => {
      cancelled = true
    }
  }, [id, dir, key, visible, t])

  const reload = useCallback(() => setReloads((count) => count + 1), [])
  const loading = doneKey !== key
  const shown = listing && listing.path === dir ? listing : null
  const failed = listError && listError.key === dir ? listError.message : null
  const maxUpload = listing?.maxUploadBytes ?? 0
  const uploading = progress !== null
  const locked = uploading || gathering

  // abandon an upload when the seat goes away
  useEffect(() => () => abortRef.current?.abort(), [])

  function go(next: string) {
    setDir(next)
    setReloads((count) => count + 1)
  }

  // --- upload ---

  async function startUpload(picked: Picked) {
    if (uploading) return
    const base = dir
    const jobs = picked.files.map(({ rel, file }) => ({ path: joinPath(base, rel), file }))
    const folders = picked.folders.map((rel) => joinPath(base, rel))
    if (picked.unreadable.length > 0 && jobs.length === 0 && folders.length === 0) {
      onError(t('files.upload.unreadable', { count: picked.unreadable.length }))
      return
    }
    if (jobs.length === 0 && folders.length === 0) {
      onError(t('files.upload.nothing'))
      return
    }
    const total = jobs.reduce((sum, job) => sum + job.file.size, 0)
    if (maxUpload > 0 && total > maxUpload) {
      onError(t('files.upload.overLimit', { size: formatBytes(total), limit: formatBytes(maxUpload) }))
      return
    }
    const existing: string[] = []
    const blocked: string[] = []
    try {
      const paths = jobs.map((job) => job.path)
      for (let start = 0; start < paths.length; start += maxCheckPaths) {
        const response = await api.checkFiles(id, { paths: paths.slice(start, start + maxCheckPaths) })
        existing.push(...response.data.existing)
        blocked.push(...response.data.blocked)
      }
    } catch (error: unknown) {
      onError(extractErrorMessage(error, t('files.upload.checkFailed')))
      return
    }
    const next = { jobs, folders, existing, blocked, unreadable: picked.unreadable.length }
    if (existing.length > 0 || blocked.length > 0) {
      setPending(next)
    } else {
      void sendUpload(next, false)
    }
  }

  // overwrite: replace the existing files; otherwise they are skipped. The
  // blocked ones are skipped either way.
  async function sendUpload(plan: PendingUpload, overwrite: boolean) {
    setPending(null)
    const skip = new Set(overwrite ? plan.blocked : [...plan.blocked, ...plan.existing])
    const jobs = plan.jobs.filter((job) => !skip.has(job.path))
    const skipped = plan.jobs.length - jobs.length + plan.unreadable
    if (jobs.length === 0 && plan.folders.length === 0) {
      onSuccess(t('files.upload.allSkipped', { count: skipped }))
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    setProgress({ done: 0, total: jobs.length, bytesDone: 0, bytesTotal: 0, current: '' })
    let outcome: UploadOutcome
    try {
      outcome = await runUpload({
        id, jobs, folders: plan.folders, overwrite, signal: controller.signal, onProgress: setProgress,
      })
    } finally {
      abortRef.current = null
      setProgress(null)
      reload()
    }
    report(outcome, skipped)
  }

  function report(outcome: UploadOutcome, skipped: number) {
    const { uploaded, failed } = outcome
    if (outcome.cancelled) {
      onSuccess(t('files.upload.cancelled', { count: uploaded }))
    } else if (uploaded > 0 || failed.length === 0) {
      onSuccess(skipped > 0
        ? t('files.upload.doneSkipped', { count: uploaded, skipped })
        : t('files.upload.done', { count: uploaded }))
    }
    if (failed.length > 0) {
      const first = failed[0]
      onError(t('files.upload.failed', { count: failed.length, path: first.path, message: first.message }))
    }
  }

  function handlePicked(list: globalThis.FileList | null) {
    const picked = fromInput(list)
    void startUpload(picked)
  }

  // --- drag and drop ---

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event.dataTransfer)) return
    event.preventDefault()
    dragDepth.current += 1
    setDragging(true)
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event.dataTransfer)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = locked ? 'none' : 'copy'
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event.dataTransfer)) return
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }

  async function handleDrop(event: DragEvent<HTMLDivElement>) {
    if (!hasFiles(event.dataTransfer)) return
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    if (locked) return
    // entries must be taken now, while the drop event lasts
    const reading = fromDrop(event.dataTransfer)
    setGathering(true)
    let picked: Picked
    try {
      picked = await reading
    } finally {
      setGathering(false)
    }
    await startUpload(picked)
  }

  // --- new folder, move, delete ---

  async function handleCreateFolder(name: string) {
    const path = joinPath(dir, name.trim())
    setBusy(true)
    try {
      await api.createFolder(id, { path })
      setPrompt(null)
      onSuccess(t('files.folder.created', { path }))
      reload()
    } catch (error: unknown) {
      onError(extractErrorMessage(error, t('files.folder.failed')))
    } finally {
      setBusy(false)
    }
  }

  function handleCreateFile(name: string) {
    setPrompt(null)
    setEditing({ path: joinPath(dir, name.trim()), create: true })
  }

  async function handleMove(value: string) {
    if (!moveTarget) return
    const from = moveTarget.path
    const to = cleanPath(value)
    setBusy(true)
    try {
      await api.moveFile(id, { from, to })
      setMoveTarget(null)
      onSuccess(t('files.move.done', { from, to }))
      reload()
    } catch (error: unknown) {
      onError(extractErrorMessage(error, t('files.move.failed')))
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return
    const { path } = deleteTarget
    setBusy(true)
    try {
      await api.deleteFile(id, path)
      setDeleteTarget(null)
      onSuccess(t('files.delete.done', { path }))
      reload()
    } catch (error: unknown) {
      onError(extractErrorMessage(error, t('files.delete.failed')))
    } finally {
      setBusy(false)
    }
  }

  const handleSaved = useCallback((path: string, created: boolean) => {
    onSuccess(created ? t('files.editor.created', { path }) : t('files.editor.saved', { path }))
    reload()
  }, [onSuccess, reload, t])

  // --- render ---

  const crumbs = dir ? dir.split('/') : []
  const entries = shown?.entries ?? []
  const percent = progress && progress.bytesTotal > 0
    ? Math.min(100, Math.round((progress.bytesDone / progress.bytesTotal) * 100))
    : progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0
  const [emptyBefore, emptyAfter = ''] = t('files.empty.text').split('{path}')

  return (
    <div
      className={styles.panel}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={(event) => void handleDrop(event)}
    >
      <div className={styles.chrome}>
        <span className={styles.dots} aria-hidden="true"><i /><i /><i /></span>
        <span className={styles.chromeTitle}>~/office/{id}/upload/{dir ? `${dir}/` : ''}</span>
        <span className={styles.chromeMeta}>
          {shown ? t('files.count', { count: shown.entries.length }) : ''}
          {maxUpload > 0 && <span className={styles.chromeLimit}>{t('files.limit', { limit: formatBytes(maxUpload) })}</span>}
        </span>
      </div>

      <div className={styles.toolbar}>
        <nav className={styles.crumbs} aria-label={t('files.breadcrumb')}>
          <button
            type="button"
            className={styles.crumb}
            onClick={() => go('')}
            aria-current={dir === '' ? 'location' : undefined}
          >
            upload
          </button>
          {crumbs.map((part, index) => {
            const path = crumbs.slice(0, index + 1).join('/')
            const last = index === crumbs.length - 1
            return (
              <span key={path} className={styles.crumbPart}>
                <span className={styles.crumbSep} aria-hidden="true">/</span>
                <button
                  type="button"
                  className={styles.crumb}
                  onClick={() => go(path)}
                  aria-current={last ? 'location' : undefined}
                >
                  {part}
                </button>
              </span>
            )
          })}
        </nav>

        <div className={styles.tools} role="toolbar" aria-label={t('files.toolbar')}>
          <button type="button" className={`${styles.tool} ${styles.toolPrimary}`} onClick={() => fileInput.current?.click()} disabled={locked}>
            <Icon name="upload" />
            <span>{t('files.action.uploadFiles')}</span>
          </button>
          <button type="button" className={styles.tool} onClick={() => folderInput.current?.click()} disabled={locked}>
            <Icon name="uploadFolder" />
            <span>{t('files.action.uploadFolder')}</span>
          </button>
          <button type="button" className={styles.tool} onClick={() => setPrompt('folder')} disabled={locked}>
            <Icon name="newFolder" />
            <span>{t('files.action.newFolder')}</span>
          </button>
          <button type="button" className={styles.tool} onClick={() => setPrompt('file')} disabled={locked}>
            <Icon name="newFile" />
            <span>{t('files.action.newFile')}</span>
          </button>
          <button
            type="button"
            className={`${styles.tool} ${styles.toolIcon} ${loading ? styles.spinning : ''}`}
            onClick={reload}
            aria-label={t('files.action.refresh')}
            title={t('files.action.refresh')}
          >
            <Icon name="refresh" />
          </button>
        </div>

        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          tabIndex={-1}
          onChange={(event) => {
            handlePicked(event.currentTarget.files)
            event.currentTarget.value = ''
          }}
        />
        <input
          ref={(element) => {
            folderInput.current = element
            // not a React prop: set on the element
            if (element) element.webkitdirectory = true
          }}
          type="file"
          multiple
          hidden
          tabIndex={-1}
          onChange={(event) => {
            handlePicked(event.currentTarget.files)
            event.currentTarget.value = ''
          }}
        />
      </div>

      {(progress || gathering) && (
        <div className={styles.progress} role="status" aria-live="polite">
          <div className={styles.progressHead}>
            <span className={styles.progressLabel}>
              {progress && !gathering
                ? t('files.upload.progress', { done: progress.done, total: progress.total })
                : t('files.upload.gathering')}
            </span>
            {progress && progress.bytesTotal > 0 && (
              <span className={styles.progressBytes}>
                {formatBytes(progress.bytesDone)} / {formatBytes(progress.bytesTotal)} · {percent}%
              </span>
            )}
            {progress && (
              <button type="button" className={styles.progressCancel} onClick={() => abortRef.current?.abort()}>
                {t('files.upload.cancel')}
              </button>
            )}
          </div>
          <div
            className={styles.progressTrack}
            role="progressbar"
            aria-label={t('files.upload.progressLabel')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={gathering ? undefined : percent}
          >
            <span className={`${styles.progressFill} ${gathering ? styles.progressIndeterminate : ''}`} style={{ width: gathering ? undefined : `${percent}%` }} />
          </div>
          {progress?.current && <code className={styles.progressFile}>{progress.current}</code>}
        </div>
      )}

      <div className={styles.listWrap} aria-busy={loading}>
        {loading && <span className={styles.loadingBar} aria-hidden="true" />}

        {failed ? (
          <div className={styles.state} role="alert">
            <p className={styles.stateCode}>ERR // upload/{dir}</p>
            <p className={styles.stateText}>{failed}</p>
            <div className={styles.stateActions}>
              <button type="button" className={styles.tool} onClick={reload}>{t('common.retry')}</button>
              {dir !== '' && (
                <button type="button" className={styles.tool} onClick={() => go('')}>{t('files.backToRoot')}</button>
              )}
            </div>
          </div>
        ) : !shown ? (
          <div className={styles.state}>
            <span className={styles.spinner} aria-hidden="true" />
            <p className={styles.stateText}>{t('common.loading')}</p>
          </div>
        ) : entries.length === 0 && dir === '' ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon} aria-hidden="true"><Icon name="drop" size={30} /></span>
            <p className={styles.emptyTitle}>{t('files.empty.title')}</p>
            <p className={styles.emptyText}>{t('files.empty.drop')}</p>
            <p className={styles.emptyText}>
              {emptyBefore}<code>upload/</code>{emptyAfter}
            </p>
            <p className={styles.emptyExample}><code>{t('files.empty.example')}</code></p>
          </div>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t('files.column.name')}</th>
                <th scope="col" className={styles.colSize}>{t('files.column.size')}</th>
                <th scope="col" className={styles.colTime}>{t('files.column.modified')}</th>
                <th scope="col" className={styles.colActions}><span className={styles.srOnly}>{t('files.column.actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {dir !== '' && (
                <tr className={styles.upRow}>
                  <td colSpan={4}>
                    <button type="button" className={styles.nameButton} onClick={() => go(parentPath(dir))}>
                      <span className={styles.typeIcon} aria-hidden="true"><Icon name="up" /></span>
                      <span className={styles.name}>..</span>
                      <span className={styles.upHint}>{t('files.up')}</span>
                    </button>
                  </td>
                </tr>
              )}
              {entries.length === 0 && (
                <tr>
                  <td colSpan={4} className={styles.emptyFolder}>{t('files.emptyFolder')}</td>
                </tr>
              )}
              {entries.map((entry) => {
                const isDir = entry.type === 'dir'
                return (
                  <tr key={entry.path} className={styles[`row-${entry.type}`]}>
                    <td className={styles.colName}>
                      <button
                        type="button"
                        className={styles.nameButton}
                        onClick={() => (isDir ? go(entry.path) : setEditing({ path: entry.path, create: false }))}
                        title={isDir ? t('files.openFolder', { name: entry.name }) : t('files.openFile', { name: entry.name })}
                      >
                        <span className={`${styles.typeIcon} ${styles[`icon-${entry.type}`]}`} aria-hidden="true">
                          <Icon name={entryIcon(entry)} />
                        </span>
                        <span className={styles.name}>{entry.name}{isDir ? '/' : ''}</span>
                        {entry.type === 'link' && <span className={styles.badge}>{t('files.type.link')}</span>}
                      </button>
                    </td>
                    <td className={styles.colSize}>{isDir ? '—' : formatBytes(entry.size)}</td>
                    <td className={styles.colTime}>{formatModified(entry.modifiedAt)}</td>
                    <td className={styles.colActions}>
                      <span className={styles.rowActions}>
                        {!isDir && (
                          <a
                            className={styles.rowAction}
                            href={downloadUrl(id, entry.path)}
                            download={entry.name}
                            aria-label={t('files.action.downloadName', { name: entry.name })}
                            title={t('files.action.download')}
                          >
                            <Icon name="download" />
                          </a>
                        )}
                        <button
                          type="button"
                          className={styles.rowAction}
                          onClick={() => setMoveTarget(entry)}
                          aria-label={t('files.action.moveName', { name: entry.name })}
                          title={t('files.action.move')}
                        >
                          <Icon name="rename" />
                        </button>
                        <button
                          type="button"
                          className={`${styles.rowAction} ${styles.rowActionDanger}`}
                          onClick={() => setDeleteTarget(entry)}
                          aria-label={t('files.action.deleteName', { name: entry.name })}
                          title={t('files.action.delete')}
                        >
                          <Icon name="trash" />
                        </button>
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}

        {dragging && (
          <div className={styles.dropOverlay} aria-hidden="true">
            <div className={styles.dropCard}>
              <span className={styles.dropIcon}><Icon name="drop" size={34} /></span>
              <p className={styles.dropTitle}>{locked ? t('files.drop.busy') : t('files.drop.title')}</p>
              <p className={styles.dropTarget}><code>upload/{dir ? `${dir}/` : ''}</code></p>
            </div>
          </div>
        )}
      </div>

      {prompt === 'folder' && (
        <PromptDialog
          title={t('files.folder.title')}
          kicker="upload://mkdir"
          label={t('files.folder.label')}
          hint={<code>upload/{dir ? `${dir}/` : ''}…</code>}
          placeholder={t('files.folder.placeholder')}
          submitLabel={t('files.folder.submit')}
          busy={busy}
          validate={(value) => nameProblem(value.trim())}
          onSubmit={(value) => void handleCreateFolder(value)}
          onClose={() => setPrompt(null)}
        />
      )}

      {prompt === 'file' && (
        <PromptDialog
          title={t('files.newFile.title')}
          kicker="upload://touch"
          label={t('files.newFile.label')}
          hint={<code>upload/{dir ? `${dir}/` : ''}…</code>}
          placeholder={t('files.newFile.placeholder')}
          submitLabel={t('files.newFile.submit')}
          validate={(value) => {
            const name = value.trim()
            const problem = nameProblem(name)
            if (problem) return problem
            return entries.some((entry) => entry.name === name) ? 'files.name.exists' : null
          }}
          onSubmit={handleCreateFile}
          onClose={() => setPrompt(null)}
        />
      )}

      {moveTarget && (
        <PromptDialog
          title={t('files.move.title', { name: moveTarget.name })}
          kicker="upload://mv"
          label={t('files.move.label')}
          hint={t('files.move.hint')}
          initial={moveTarget.path}
          submitLabel={t('files.move.submit')}
          busy={busy}
          validate={(value) => pathProblem(cleanPath(value))}
          onSubmit={(value) => void handleMove(value)}
          onClose={() => setMoveTarget(null)}
        />
      )}

      {deleteTarget && (
        <DeleteDialog
          entry={deleteTarget}
          busy={busy}
          onConfirm={() => void handleDelete()}
          onClose={() => setDeleteTarget(null)}
        />
      )}

      {pending && (
        <ConflictDialog
          existing={pending.existing}
          blocked={pending.blocked}
          others={pending.jobs.length - pending.existing.length - pending.blocked.length}
          onOverwrite={() => void sendUpload(pending, true)}
          onSkip={() => void sendUpload(pending, false)}
          onClose={() => setPending(null)}
        />
      )}

      {editing && (
        <TextEditorDialog
          key={editing.path}
          id={id}
          path={editing.path}
          create={editing.create}
          onSaved={handleSaved}
          onError={onError}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}
