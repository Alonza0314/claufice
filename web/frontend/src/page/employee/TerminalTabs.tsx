import { useRef, type KeyboardEvent } from 'react'
import { panelId, tabId, type TerminalTab } from './terminalTabIds'
import { useI18n } from '../../i18n'
import styles from './terminal.module.css'

interface TerminalTabsProps {
  // prefix for the tab / panel element ids
  idBase: string
  current: TerminalTab
  // the shell tabs, in order
  shells: number[]
  // shells that ended on their own (the tab stays until it is closed)
  ended: number[]
  // how: a pointer click focuses the terminal, a key press keeps the focus on the tab
  onSelect: (tab: TerminalTab, how: 'pointer' | 'keyboard') => void
  // the × of a shell tab (or Delete on it)
  onClose: (shell: number) => void
  onAdd: () => void
  adding: boolean
  // why 「＋」 is off ('' when it is not), e.g. the 10 shell limit
  addBlocked: string
}

// The 「Claude」「檔案」「Shell N」… tabs above the seat's terminal (WAI-ARIA
// tabs, activated on arrow keys, Home and End; Delete closes a shell tab),
// then 「＋」. Claude and Files are fixed; only shell tabs close.
export default function TerminalTabs({ idBase, current, shells, ended, onSelect, onClose, onAdd, adding, addBlocked }: TerminalTabsProps) {
  const { t } = useI18n()
  const refs = useRef(new Map<TerminalTab, HTMLButtonElement>())
  const tabs: TerminalTab[] = ['claude', 'files', ...shells]

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.indexOf(current)
    let next = -1
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = tabs.length - 1
    else if (event.key === 'Delete' && typeof current === 'number') {
      event.preventDefault()
      onClose(current)
      return
    }
    if (next < 0) return
    event.preventDefault()
    const tab = tabs[next]
    onSelect(tab, 'keyboard')
    const element = refs.current.get(tab)
    element?.focus()
    element?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  function setRef(tab: TerminalTab) {
    return (element: HTMLButtonElement | null) => {
      if (element) refs.current.set(tab, element)
      else refs.current.delete(tab)
    }
  }

  return (
    <div className={styles.tabBar}>
      <div className={styles.tabList} role="tablist" aria-label={t('seat.tabs.label')} onKeyDown={handleKey}>
        {tabs.map((tab) => {
          const selected = tab === current
          const isShell = typeof tab === 'number'
          const label = isShell ? `Shell ${tab}` : tab === 'files' ? t('seat.tabs.files') : 'Claude'
          const isEnded = isShell && ended.includes(tab)
          return (
            <span key={tab} role="presentation" className={`${styles.tabItem} ${selected ? styles.tabSelected : ''}`}>
              <button
                ref={setRef(tab)}
                type="button"
                role="tab"
                id={tabId(idBase, tab)}
                aria-selected={selected}
                aria-controls={panelId(idBase, tab)}
                aria-keyshortcuts={isShell ? 'Delete' : undefined}
                tabIndex={selected ? 0 : -1}
                className={styles.tab}
                // detail is 0 for a click made with Enter / Space
                onClick={(event) => onSelect(tab, event.detail > 0 ? 'pointer' : 'keyboard')}
              >
                {label}
                {isEnded && <span className={styles.tabEnded}>{t('seat.tabs.ended')}</span>}
              </button>
              {isShell && (
                <button
                  type="button"
                  className={styles.tabClose}
                  tabIndex={-1}
                  aria-label={isEnded ? t('seat.tabs.closeLabel', { tab: label }) : t('seat.tabs.endLabel', { tab: label })}
                  title={isEnded ? t('seat.tabs.closeTitle') : t('seat.tabs.endTitle')}
                  onClick={() => onClose(tab)}
                >
                  ×
                </button>
              )}
            </span>
          )
        })}
      </div>
      <button
        type="button"
        className={styles.tabAdd}
        onClick={onAdd}
        disabled={adding || addBlocked !== ''}
        aria-label={addBlocked ? t('seat.tabs.addBlocked', { reason: addBlocked }) : t('seat.tabs.add')}
        title={addBlocked || t('seat.tabs.add')}
      >
        {adding ? '…' : '＋'}
      </button>
      {addBlocked && <span className={styles.tabNote}>{addBlocked}</span>}
    </div>
  )
}
