import { PermissionMode } from '../api'

// Formatting shared by the office and seat pages.

export interface PermissionOption {
  value: PermissionMode
  label: string
  hint: string
}

// the three permission modes, as the hire dialog offers them
export const permissionOptions: PermissionOption[] = [
  { value: PermissionMode.Manual, label: '每次詢問', hint: '每個動作都先問你' },
  { value: PermissionMode.AcceptEdits, label: '自動改檔案', hint: '改檔案不問，跑指令會問' },
  { value: PermissionMode.Plan, label: '只規劃', hint: '只出計畫不動手' },
]

export function permissionLabel(mode: string): string {
  return permissionOptions.find((option) => option.value === mode)?.label ?? mode
}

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

const pad = (n: number) => String(n).padStart(2, '0')

// 2026-12-22
export function formatDate(value?: string): string {
  const date = parse(value)
  if (!date) return '—'
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// 14:05, or 12-21 14:05 when not today
export function formatClock(value?: string, now = new Date()): string {
  const date = parse(value)
  if (!date) return ''
  const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  if (date.toDateString() === now.toDateString()) return clock
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${clock}`
}

// the full local time, for a title attribute
export function formatFull(value?: string): string {
  const date = parse(value)
  return date ? date.toLocaleString('zh-TW', { hour12: false }) : ''
}

// 剛剛 / 3 分鐘前 / 2 小時前 / 5 天前
export function formatRelative(value?: string, now = Date.now()): string {
  const date = parse(value)
  if (!date) return ''
  const seconds = Math.max(0, Math.round((now - date.getTime()) / 1000))
  if (seconds < 45) return '剛剛'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} 分鐘前`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} 小時前`
  const days = Math.round(hours / 24)
  return `${days} 天前`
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
  if (unit === 0) return `${value} B`
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`
}

// what a pending approval asks for, in one line: 要使用 Bash：ls -la
export function approvalLine(approval: { toolName: string, summary: string }): string {
  const tool = approval.toolName || '工具'
  return approval.summary ? `要使用 ${tool}：${approval.summary}` : `要使用 ${tool}`
}

// time left until a deadline: 8 分鐘 / 不到 1 分鐘; '' once it has passed
export function formatRemaining(value?: string, now = Date.now()): string {
  const date = parse(value)
  if (!date) return ''
  const seconds = Math.round((date.getTime() - now) / 1000)
  if (seconds <= 0) return ''
  if (seconds < 60) return '不到 1 分鐘'
  return `${Math.floor(seconds / 60)} 分鐘`
}
