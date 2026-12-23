import { currentLang, t } from '../i18n'

// Formatting shared by the office and seat pages.

// a claude session id, short enough for a card: the first block of the uuid
export function shortSessionId(sessionId: string): string {
  if (!sessionId) return ''
  const head = sessionId.split('-', 1)[0]
  return head.length < sessionId.length ? `${head}…` : sessionId
}

function parse(value?: string): Date | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

// Dates, times and numbers come from Intl in the UI language. The
// formatters are kept per language (they are not cheap to create).
const formatters = new Map<string, Intl.DateTimeFormat | Intl.RelativeTimeFormat | Intl.NumberFormat>()

function cached<T extends Intl.DateTimeFormat | Intl.RelativeTimeFormat | Intl.NumberFormat>(name: string, make: (lang: string) => T): T {
  const lang = currentLang()
  const key = `${lang}|${name}`
  let formatter = formatters.get(key)
  if (!formatter) {
    formatter = make(lang)
    formatters.set(key, formatter)
  }
  return formatter as T
}

// Chinese clocks read 14:05 (not 下午02:05); English keeps its own 2:05 PM
function hours(lang: string): Intl.DateTimeFormatOptions {
  return lang === 'zh-TW' ? { hourCycle: 'h23' } : {}
}

// 2026年12月22日 / Dec 22, 2026
export function formatDate(value?: string): string {
  const date = parse(value)
  if (!date) return '—'
  return cached('date', (lang) => new Intl.DateTimeFormat(lang, { dateStyle: 'medium' })).format(date)
}

// 14:05 (2:05 PM), or with the month and day when not today
export function formatClock(value?: string, now = new Date()): string {
  const date = parse(value)
  if (!date) return ''
  if (date.toDateString() === now.toDateString()) {
    return cached('clock', (lang) => new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit', ...hours(lang) })).format(date)
  }
  return cached('dayClock', (lang) => new Intl.DateTimeFormat(lang, {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', ...hours(lang),
  })).format(date)
}

// the full local time, for a title attribute
export function formatFull(value?: string): string {
  const date = parse(value)
  if (!date) return ''
  return cached('full', (lang) => new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'medium', ...hours(lang) })).format(date)
}

// 剛剛 / 3 分鐘前 / 2 小時前 / 5 天前 (just now / 3 minutes ago / ...)
export function formatRelative(value?: string, now = Date.now()): string {
  const date = parse(value)
  if (!date) return ''
  const seconds = Math.max(0, Math.round((now - date.getTime()) / 1000))
  if (seconds < 45) return t('common.time.justNow')
  const relative = cached('relative', (lang) => new Intl.RelativeTimeFormat(lang, { numeric: 'always' }))
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return relative.format(-minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (hours < 24) return relative.format(-hours, 'hour')
  return relative.format(-Math.round(hours / 24), 'day')
}

// 512 B / 3.4 KB / 120 MB / 1.2 GB
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = unit > 0 && value < 10 ? 1 : 0
  const number = cached(`number${digits}`, (lang) => new Intl.NumberFormat(lang, {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }))
  return `${number.format(value)} ${units[unit]}`
}

// what a pending approval asks for, in one line: 要使用 Bash：ls -la
export function approvalLine(approval: { toolName: string, summary: string }): string {
  const tool = approval.toolName || t('approval.aTool')
  return approval.summary ? t('approval.wantsFor', { tool, summary: approval.summary }) : t('approval.wants', { tool })
}

// time left until a deadline: 8 分鐘 / 不到 1 分鐘 (8 minutes / less than a
// minute); '' once it has passed
export function formatRemaining(value?: string, now = Date.now()): string {
  const date = parse(value)
  if (!date) return ''
  const seconds = Math.round((date.getTime() - now) / 1000)
  if (seconds <= 0) return ''
  if (seconds < 60) return t('format.underAMinute')
  return cached('minutes', (lang) => new Intl.NumberFormat(lang, { style: 'unit', unit: 'minute', unitDisplay: 'long' }))
    .format(Math.floor(seconds / 60))
}
