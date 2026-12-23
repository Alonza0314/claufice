import { PermissionMode } from '../../api'
import { t, type MessageKey } from '../../i18n'

// The three permission modes in the office's words (namespace "office"),
// translated when called. Shared by the hire dialog, the seat and the
// former employees page.

export const permissionModes: PermissionMode[] = [
  PermissionMode.Manual,
  PermissionMode.AcceptEdits,
  PermissionMode.Plan,
]

const labelKeys: Record<PermissionMode, MessageKey> = {
  [PermissionMode.Manual]: 'office.mode.manual',
  [PermissionMode.AcceptEdits]: 'office.mode.acceptEdits',
  [PermissionMode.Plan]: 'office.mode.plan',
}

const hintKeys: Record<PermissionMode, MessageKey> = {
  [PermissionMode.Manual]: 'office.mode.manual.hint',
  [PermissionMode.AcceptEdits]: 'office.mode.acceptEdits.hint',
  [PermissionMode.Plan]: 'office.mode.plan.hint',
}

function known(mode: string): mode is PermissionMode {
  return mode in labelKeys
}

// e.g. 每次詢問 / Ask every time; an unknown mode as it is
export function permissionModeLabel(mode: string): string {
  return known(mode) ? t(labelKeys[mode]) : mode
}

export function permissionModeHint(mode: string): string {
  return known(mode) ? t(hintKeys[mode]) : ''
}
