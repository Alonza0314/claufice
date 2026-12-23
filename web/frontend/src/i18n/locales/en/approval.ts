import type zh from '../zh-TW/approval'
import type { Dictionary } from '../../types'

const approval: Dictionary<typeof zh> = {
  'approval.aTool': 'a tool',
  'approval.wants': 'Wants to use {tool}',
  'approval.wantsFor': 'Wants to use {tool}: {summary}',
  'approval.wantsBefore': 'Wants to use ',
  'approval.wantsAfter': '',
  'approval.cardLabel': '{name} needs approval to use {tool}',
  'approval.until': 'After {time}, answer in the terminal only',
  'approval.expired': 'Timed out',
  'approval.remaining': 'Back to the terminal in {time}',
  'approval.noSummary': 'No summary; expand to see the full input',
  'approval.fullInput': 'Full input',
  'approval.expiredHint': 'It can no longer be answered here; answer in their terminal.',
  'approval.reason': 'Reason for denying',
  'approval.reasonOptional': 'optional; claude reads it',
  'approval.reasonPlaceholder': 'e.g. Leave the main branch alone; use a new branch',
  'approval.sending': 'Sending…',
  'approval.confirmDeny': 'Deny',
  'approval.allow': 'Allow',
  'approval.deny': 'Deny',
  'approval.allowLabel': 'Allow {name} to use {tool}',
  'approval.denyLabel': 'Deny {name} the use of {tool}',
}

export default approval
