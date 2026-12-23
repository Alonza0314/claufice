import type zh from '../zh-TW/topbar'
import type { Dictionary } from '../../types'

const topbar: Dictionary<typeof zh> = {
  'topbar.home': 'Claude Office: the office',
  'topbar.nav': 'Main',
  'topbar.office': 'Office',
  'topbar.former': 'Former staff',
  'topbar.quotaFull': 'The limit of employees at work is reached',
  'topbar.quotaHint': 'Employees at work (setting office.maxActive)',
  'topbar.atWork': 'At work',
  'topbar.hire': 'Hire',
  'topbar.account': 'Signed-in account',
  'topbar.logout': 'Sign out',

  'topbar.bell.title': 'Needs you',
  'topbar.bell.count': 'Needs you: {count} employees',
  'topbar.bell.count_one': 'Needs you: 1 employee',
  'topbar.bell.none': 'Needs you: nobody',
  'topbar.bell.empty': 'Nobody is waiting for you.',
  'topbar.bell.unsupported': 'Desktop notifications need https or localhost. For now you are only alerted in this tab.',
  'topbar.bell.denied': 'The browser blocks desktop notifications. To turn them on, click the site info icon left of the address bar, set "Notifications" to "Allow", then reload the page.',
  'topbar.bell.granted': 'Desktop notifications are on: you are alerted even when this tab is in the background or you are on another page',
  'topbar.bell.offer': 'Want alerts while this tab is in the background? Turn on desktop notifications to see a pop-up when someone needs you.',
  'topbar.bell.enable': 'Turn on desktop notifications',
  'topbar.bell.skip': 'No thanks',
}

export default topbar
