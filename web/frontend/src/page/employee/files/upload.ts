import axios from 'axios'
import { api, extractErrorMessage } from '../../../apiClient'
import { t } from '../../../i18n'

// The upload queue: empty folders first, then the files one at a time
// (POST .../files/upload, the body is the file itself), so every file has
// its own progress and one failure does not stop the rest.

export interface UploadJob {
  // where it goes, relative to upload/
  path: string
  file: File
}

export interface UploadProgress {
  // files finished (uploaded or failed) and in all
  done: number
  total: number
  bytesDone: number
  bytesTotal: number
  // the file being sent now
  current: string
}

export interface UploadFailure {
  path: string
  message: string
}

export interface UploadOutcome {
  uploaded: number
  folders: number
  failed: UploadFailure[]
  cancelled: boolean
}

interface UploadOptions {
  id: string
  jobs: UploadJob[]
  folders: string[]
  overwrite: boolean
  signal: AbortSignal
  onProgress: (progress: UploadProgress) => void
}

function cancelled(error: unknown, signal: AbortSignal): boolean {
  return signal.aborted || axios.isCancel(error)
}

export async function runUpload({ id, jobs, folders, overwrite, signal, onProgress }: UploadOptions): Promise<UploadOutcome> {
  const outcome: UploadOutcome = { uploaded: 0, folders: 0, failed: [], cancelled: false }
  const bytesTotal = jobs.reduce((sum, job) => sum + job.file.size, 0)
  let bytesDone = 0
  const report = (done: number, current: string, sending = 0) => onProgress({
    done, total: jobs.length, bytesDone: bytesDone + sending, bytesTotal, current,
  })

  for (const folder of folders) {
    if (signal.aborted) {
      outcome.cancelled = true
      return outcome
    }
    report(0, folder)
    try {
      await api.createFolder(id, { path: folder }, { signal })
      outcome.folders += 1
    } catch (error: unknown) {
      if (cancelled(error, signal)) {
        outcome.cancelled = true
        return outcome
      }
      outcome.failed.push({ path: folder, message: extractErrorMessage(error, t('files.upload.folderFailed')) })
    }
  }

  for (const [index, job] of jobs.entries()) {
    if (signal.aborted) {
      outcome.cancelled = true
      break
    }
    report(index, job.path)
    try {
      await api.uploadFile(id, job.path, job.file, overwrite, {
        signal,
        onUploadProgress: (event) => report(index, job.path, Math.min(event.loaded, job.file.size)),
      })
      outcome.uploaded += 1
    } catch (error: unknown) {
      if (cancelled(error, signal)) {
        outcome.cancelled = true
        break
      }
      outcome.failed.push({ path: job.path, message: extractErrorMessage(error, t('files.upload.fileFailed')) })
    }
    bytesDone += job.file.size
    report(index + 1, job.path)
  }
  return outcome
}
