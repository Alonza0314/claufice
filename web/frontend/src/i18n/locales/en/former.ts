import type zh from '../zh-TW/former'
import type { Dictionary } from '../../types'

const former: Dictionary<typeof zh> = {
  'former.title': 'Former employees',
  'former.meta': 'Dismissed employees\' folders are in {path}. Rehiring brings them back with their folder and conversation',
  'former.loading': 'Loading',
  'former.loadFailed': 'Could not load the former employees',
  'former.empty.title': 'No former employees yet',
  'former.empty.text': 'Everyone is still at their desk. Dismissed employees show up here, with their folder and conversation kept, ready to come back.',
  'former.empty.back': '← Back to the office',

  'former.dismissedAt': 'Dismissed',
  'former.createdAt': 'Hired',
  'former.size': 'Size',
  'former.session': 'Session',
  'former.rehire': 'Rehire',
  'former.rehiring': 'Rehiring…',
  'former.delete': 'Delete forever',
  'former.taken': 'An employee or folder with this name already exists: {path}',

  'former.rehired': 'Welcome back, {name}! The folder is back at ~/office/{folder}',
  'former.rehiredStartFailed': 'Rehired {name}, but could not start work: {message}',
  'former.rehireFailed': 'Could not rehire',
  'former.deleted': 'Deleted {name}\'s folder forever',
  'former.deletedWithTranscripts': 'Deleted {name}\'s folder and conversation records forever',
  'former.deleteFailed': 'Could not delete',

  'former.purge.title': 'Delete {name} forever?',
  'former.purge.text': 'This deletes their folder and every file in it. It ',
  'former.purge.irreversible': 'cannot be undone',
  'former.purge.textAfter': ', and they can no longer be rehired.',
  'former.purge.confirmLabel': 'Type the folder name {folder} to confirm',
  'former.purge.transcripts': 'Also delete claude\'s conversation records ({path})',
  'former.purge.transcriptsHint': 'Unchecked, the records stay in claude\'s own folder.',
  'former.purge.deleting': 'Deleting…',
}

export default former
