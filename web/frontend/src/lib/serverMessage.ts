import { t, type MessageKey } from '../i18n'

// The backend answers errors in English ({message}). translateServerMessage
// shows them in the UI language through the "errors" namespace: exact
// messages by the table, messages with values by the patterns. A message
// it doesn't know is shown as it is.

const exact: Record<string, MessageKey> = {
  'Invalid username or incorrect password': 'errors.invalidCredentials',
  'Too many attempts; try again later': 'errors.tooManyAttempts',
  'Not signed in': 'errors.notSignedIn',
  'No refresh token': 'errors.noRefreshToken',
  'Login successful': 'errors.loginSuccessful',
  'Session renewed': 'errors.sessionRenewed',
  'Interrupted': 'errors.interrupted',

  'Invalid request': 'errors.invalidRequest',
  'Not found': 'errors.notFound',
  'limit must be a number': 'errors.limitNumber',
  'decision must be allow or deny': 'errors.decision',
  'Invalid hook input': 'errors.invalidHookInput',
  'Invalid hook token': 'errors.invalidHookToken',
  'Missing hook_event_name': 'errors.missingHookEvent',
  'Failed to create JWT': 'errors.createJwt',

  'The office is not set up': 'errors.officeNotSetUp',
  'The claude CLI was not found (office.claudePath)': 'errors.claudeNotFound',
  'No such employee': 'errors.noSuchEmployee',
  'No such former employee': 'errors.noSuchFormer',
  'Invalid former employee id': 'errors.invalidFormerId',
  'Invalid folder name: use 1–40 lowercase letters, digits or \'-\', not starting with \'-\'': 'errors.folderName',
  'Invalid folder name: outside the office': 'errors.folderOutside',
  'Invalid stored folder name': 'errors.storedFolder',
  'Invalid permission mode: use manual, acceptEdits or plan': 'errors.permissionMode',
  'An employee with this folder already exists': 'errors.folderTaken',
  'The employee\'s folder is missing': 'errors.folderMissing',
  'The job description must be at most 64 KB': 'errors.profileSize',
  'Already running': 'errors.alreadyRunning',
  'Not running': 'errors.notRunning',
  'Dismissed a moment ago: try again in a second': 'errors.dismissedJustNow',
  'Started, but failed to save the employee': 'errors.startedNotSaved',
  'This approval was already answered or has expired': 'errors.approvalGone',

  'No such shell': 'errors.noSuchShell',
  'Shell numbers ran out: close the shells and start again from 1': 'errors.shellNumbers',

  'Invalid path': 'errors.files.invalidPath',
  'No such file or folder': 'errors.files.notFound',
  'Not a text file': 'errors.files.notText',
  'Too large to edit (over 1 MiB)': 'errors.files.tooLargeToEdit',
  'The text is larger than 1 MiB': 'errors.files.textTooLarge',
  'The file changed since it was opened': 'errors.files.changed',
  'Cannot move a folder into itself': 'errors.files.moveIntoItself',
  'The upload folder itself cannot be deleted or moved': 'errors.files.uploadRoot',
  'The upload folder is not a plain folder': 'errors.files.uploadNotPlain',
  'Failed to read the upload folder': 'errors.files.readFailed',
  'Failed to write the file': 'errors.files.writeFailed',
  'Failed to delete': 'errors.files.deleteFailed',
  'Failed to move': 'errors.files.moveFailed',

  'Failed to create the folder': 'errors.failed.createFolder',
  'Failed to create the former employees\' folder': 'errors.failed.createFormerFolder',
  'Failed to delete CLAUDE.md': 'errors.failed.deleteClaudeMd',
  'Failed to delete the folder': 'errors.failed.deleteFolder',
  'Failed to delete the record': 'errors.failed.deleteRecord',
  'Failed to delete the transcripts': 'errors.failed.deleteTranscripts',
  'Failed to dismiss the employee': 'errors.failed.dismiss',
  'Failed to end the shell': 'errors.failed.endShell',
  'Failed to interrupt the session': 'errors.failed.interrupt',
  'Failed to list former employees': 'errors.failed.listFormer',
  'Failed to list the former employees': 'errors.failed.listFormer',
  'Failed to list the activity': 'errors.failed.listActivity',
  'Failed to list the employees': 'errors.failed.listEmployees',
  'Failed to move the folder': 'errors.failed.moveFolder',
  'Failed to move the folder back': 'errors.failed.moveFolderBack',
  'Failed to read CLAUDE.md': 'errors.failed.readClaudeMd',
  'Failed to read the employee': 'errors.failed.readEmployee',
  'Failed to read the former employee': 'errors.failed.readFormer',
  'Failed to record the event': 'errors.failed.recordEvent',
  'Failed to rehire the employee': 'errors.failed.rehire',
  'Failed to save the dismissal': 'errors.failed.saveDismissal',
  'Failed to save the employee': 'errors.failed.saveEmployee',
  'Failed to start the session': 'errors.failed.startSession',
  'Failed to start the shell': 'errors.failed.startShell',
  'Failed to stop the session': 'errors.failed.stopSession',
  'Failed to write CLAUDE.md': 'errors.failed.writeClaudeMd',
}

// Each pattern's named groups become the message's {placeholders}; an
// `inner` group is a backend message itself and is translated too.
const patterns: Array<[RegExp, MessageKey]> = [
  [/^Too many employees at work: the limit is (?<n>\d+)$/, 'errors.tooManyAtWork'],
  [/^Already (?<n>\d+) shells open: close some first$/, 'errors.tooManyShells'],
  [/^Type the folder name (?<folder>.+) to confirm$/, 'errors.confirmFolder'],
  [/^An employee with the folder (?<folder>.+) already exists$/, 'errors.folderTakenBy'],
  [/^The folder (?<folder>.+) already exists$/, 'errors.folderExists'],
  [/^The current employee (?<folder>.+) uses the same transcripts: delete without them$/, 'errors.currentTranscripts'],
  [/^The former employee (?<folder>.+) uses the same transcripts: delete without them$/, 'errors.formerTranscripts'],
  [/^The employee was created but could not start: (?<inner>.*)$/s, 'errors.createdNotStarted'],
  [/^The employee was rehired but could not start: (?<inner>.*)$/s, 'errors.rehiredNotStarted'],
  [/^The name must be 1–(?<n>\d+) characters$/, 'errors.nameLength'],
  [/^The title must be at most (?<n>\d+) characters$/, 'errors.titleLength'],
  [/^The message must be at most (?<n>\d+) characters$/, 'errors.messageLength'],
  [/^Already exists: (?<path>.+)$/s, 'errors.files.exists'],
  [/^A file or folder is in the way: (?<path>.+)$/s, 'errors.files.inTheWay'],
  [/^Not a folder: (?<path>.+)$/s, 'errors.files.notFolder'],
  [/^Not a file: (?<path>.+)$/s, 'errors.files.notFile'],
  [/^Larger than the upload limit of (?<n>\d+) MB$/, 'errors.files.tooLarge'],
  [/^Too many paths \(at most (?<n>\d+)\)$/, 'errors.files.tooManyPaths'],
  [/^limit must be 1–(?<n>\d+)$/, 'errors.limitRange'],
  [/^Invalid token(?<rest>: .*)?$/s, 'errors.invalidToken'],
  [/^Missing or invalid CSRF token/, 'errors.csrf'],
]

export function translateServerMessage(message: string): string {
  const key = exact[message]
  if (key) return t(key)
  for (const [pattern, patternKey] of patterns) {
    const match = pattern.exec(message)
    if (!match) continue
    const params: Record<string, string> = { ...match.groups }
    if (params.inner !== undefined) params.inner = translateServerMessage(params.inner)
    return t(patternKey, params)
  }
  return message
}
