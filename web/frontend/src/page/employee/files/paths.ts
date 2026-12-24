import { apiBaseUrl } from '../../../apiClient'
import { currentLang, type MessageKey } from '../../../i18n'

// Paths in the upload area, as the API takes them: relative to the
// employee's upload/ folder, '/' separated, '' is upload/ itself.

export function joinPath(dir: string, name: string): string {
  return dir ? `${dir}/${name}` : name
}

export function parentPath(path: string): string {
  const slash = path.lastIndexOf('/')
  return slash < 0 ? '' : path.slice(0, slash)
}

export function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

// a path typed by the user: no spaces around it, no '/' at either end
export function cleanPath(value: string): string {
  return value.trim().replace(/^\/+|\/+$/g, '')
}

// what is wrong with a typed path, or null;
// the backend checks again (control characters, lengths)
export function pathProblem(path: string): MessageKey | null {
  if (path === '') return 'files.name.empty'
  if (path.split('/').some((part) => part === '' || part === '.' || part === '..')) return 'files.name.invalid'
  return null
}

// a new name in the current folder: one segment, no '/'
export function nameProblem(name: string): MessageKey | null {
  if (name === '') return 'files.name.empty'
  if (name.includes('/')) return 'files.name.slash'
  if (name === '.' || name === '..') return 'files.name.invalid'
  return null
}

// GET .../files/download: same origin, so the session cookie goes with it
export function downloadUrl(id: string, path: string): string {
  return `${apiBaseUrl}/api/employees/${encodeURIComponent(id)}/files/download?path=${encodeURIComponent(path)}`
}

const timeFormats = new Map<string, Intl.DateTimeFormat>()

// 2026/12/24 14:05 (Dec 24, 2026, 2:05 PM), in the UI language
export function formatModified(value: string): string {
  const date = new Date(value)
  if (!value || Number.isNaN(date.getTime())) return '—'
  const lang = currentLang()
  let format = timeFormats.get(lang)
  if (!format) {
    format = new Intl.DateTimeFormat(lang, {
      dateStyle: 'medium',
      timeStyle: 'short',
      ...(lang === 'zh-TW' ? { hourCycle: 'h23' as const } : {}),
    })
    timeFormats.set(lang, format)
  }
  return format.format(date)
}
