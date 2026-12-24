// a tab above the seat's terminal: claude's, the upload area's files, or one
// of the employee's shells by number
export type TerminalTab = 'claude' | 'files' | number

// the ids that tie each terminal tab to its panel (aria-controls / aria-labelledby)
export function tabId(idBase: string, tab: TerminalTab) {
  return `${idBase}-tab-${tab}`
}

export function panelId(idBase: string, tab: TerminalTab) {
  return `${idBase}-panel-${tab}`
}
