import type { Lang } from './types'

// Every namespace of every language. A namespace is one file per language
// under locales/<lang>/; add a new one to both lists below. The zh-TW
// files are the source: their keys are the MessageKey type, and the other
// languages must match them exactly (see types.ts).
import zhCommon from './locales/zh-TW/common'
import enCommon from './locales/en/common'
import zhStatus from './locales/zh-TW/status'
import enStatus from './locales/en/status'
import zhActivity from './locales/zh-TW/activity'
import enActivity from './locales/en/activity'
import zhApproval from './locales/zh-TW/approval'
import enApproval from './locales/en/approval'
import zhTopbar from './locales/zh-TW/topbar'
import enTopbar from './locales/en/topbar'
import zhNotify from './locales/zh-TW/notify'
import enNotify from './locales/en/notify'
import zhLogin from './locales/zh-TW/login'
import enLogin from './locales/en/login'
import zhFormat from './locales/zh-TW/format'
import enFormat from './locales/en/format'
import zhErrors from './locales/zh-TW/errors'
import enErrors from './locales/en/errors'
import zhComponents from './locales/zh-TW/components'
import enComponents from './locales/en/components'
import zhOffice from './locales/zh-TW/office'
import enOffice from './locales/en/office'
import zhSeat from './locales/zh-TW/seat'
import enSeat from './locales/en/seat'
import zhFormer from './locales/zh-TW/former'
import enFormer from './locales/en/former'
import zhFiles from './locales/zh-TW/files'
import enFiles from './locales/en/files'

const zhTW = {
  ...zhCommon,
  ...zhStatus,
  ...zhActivity,
  ...zhApproval,
  ...zhTopbar,
  ...zhNotify,
  ...zhLogin,
  ...zhFormat,
  ...zhErrors,
  ...zhComponents,
  ...zhOffice,
  ...zhSeat,
  ...zhFormer,
  ...zhFiles,
}

export type MessageKey = keyof typeof zhTW

const en: Record<MessageKey, string> = {
  ...enCommon,
  ...enStatus,
  ...enActivity,
  ...enApproval,
  ...enTopbar,
  ...enNotify,
  ...enLogin,
  ...enFormat,
  ...enErrors,
  ...enComponents,
  ...enOffice,
  ...enSeat,
  ...enFormer,
  ...enFiles,
}

export const messages: Record<Lang, Record<MessageKey, string>> = {
  'zh-TW': zhTW,
  en,
}
