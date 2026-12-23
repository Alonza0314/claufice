import type zh from '../zh-TW/notify'
import type { Dictionary } from '../../types'

const notify: Dictionary<typeof zh> = {
  'notify.desktopTitle': '{name}: {label}',
  'notify.go': 'Go to them',
  'notify.later': 'Dismiss {name} for now',
  'notify.loadFailed': 'Could not load the employees',
  'notify.thisAction': 'this action',
  'notify.who': '{name} to use {tool}',
  'notify.allowed': 'Allowed {who}',
  'notify.denied': 'Denied {who}',
  'notify.gone': 'This approval was already answered or has expired',
  'notify.sendFailed': 'Could not send it; try again or answer in the terminal',
  'notify.startLimit': 'The limit of employees at work is reached ({n}); send someone off duty first',
}

export default notify
