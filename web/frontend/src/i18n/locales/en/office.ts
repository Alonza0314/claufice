import type zh from '../zh-TW/office'
import type { Dictionary } from '../../types'

const office: Dictionary<typeof zh> = {
  'office.overview': 'Office overview',
  'office.heroAlt': 'Claude Office: Every session, a teammate.',
  'office.onDutyMeter': 'Employees at work',
  'office.stat.employees': 'Employees',
  'office.stat.onDuty': 'At work',
  'office.stat.limit': '/ {max} max',
  'office.stat.working': 'Working',
  'office.stat.needsYou': 'Needs you',
  'office.stat.failed': '{count} with errors',
  'office.sync.failed': 'Update failed: {error}',
  'office.sync.live': 'Live',
  'office.sync.every': 'Every {seconds}s',
  'office.loading': 'Loading',

  'office.empty.title': 'The office is empty. Hire your first teammate',
  'office.empty.text': 'Each employee is a claude running on this host, with its own folder and terminal. Give them work, watch them do it; they raise a hand when they need your decision.',
  'office.empty.chips': 'Each employee has',
  'office.empty.chipFolder': '~/office/<folder>',
  'office.empty.chipStatus': 'Live status',
  'office.empty.hire': '+ Hire your first employee',

  'office.floor.title': 'Seats',
  'office.floor.meta': 'Open a seat to give work in their terminal',
  'office.floor.emptyDesk': 'Empty seat',
  'office.floor.hire': 'Hire',
  'office.floor.deskLabel': '{name}, {status}: {detail}',
  'office.floor.deskLabelTitle': '{name} ({title}), {status}: {detail}',

  'office.waiting.title': 'Needs you',
  'office.waiting.none': 'Nobody is waiting for you',
  'office.waiting.go': 'Go',

  'office.activity.title': 'Just now',
  'office.activity.count': 'Last {count}',
  'office.activity.none': 'Nothing has happened yet.',

  'office.team.title': 'Employees',
  'office.team.onDutyLimit': 'At work {active} / {max}',
  'office.team.onDuty': '{onDuty} / {total} at work',
  'office.team.memberLabel': '{name}, {status}: {detail}',
  'office.team.hire': 'Hire',

  'office.hire.title': 'Hire',
  'office.hire.intro': 'Each employee is a claude running on this host, working in its own folder. Their seat opens once they are created.',
  'office.hire.name': 'Name',
  'office.hire.namePlaceholder': 'e.g. Ada, Frontend helper',
  'office.hire.folder': 'Folder name',
  'office.hire.folderHint': 'Lowercase letters, digits and hyphens only (not starting with a hyphen, up to 40 characters)',
  'office.hire.folderPlaceholder': '<folder>',
  'office.hire.permission': 'Permissions',
  'office.hire.limit': '{reason}. A new employee starts work as soon as they are hired.',
  'office.hire.creating': 'Creating…',
  'office.hire.submit': 'Create and start work',
  'office.hire.failed': 'Could not create the employee',

  'office.mode.manual': 'Ask every time',
  'office.mode.manual.hint': 'Asks you before every action',
  'office.mode.acceptEdits': 'Auto-edit files',
  'office.mode.acceptEdits.hint': 'Edits files freely, asks before commands',
  'office.mode.plan': 'Plan only',
  'office.mode.plan.hint': 'Makes a plan, changes nothing',
}

export default office
