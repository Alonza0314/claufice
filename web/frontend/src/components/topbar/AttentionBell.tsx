import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Avatar from '../avatar/Avatar'
import ApprovalCard from '../approval/ApprovalCard'
import { deriveStatus } from '../employeeStatus/status'
import { useOffice } from '../../office/officeContext'
import {
  desktopOfferDismissed,
  desktopPermission,
  dismissDesktopOffer,
  seatPath,
  type DesktopPermission,
} from '../../office/attention'
import { formatFull, formatRelative } from '../../lib/employeeFormat'
import { useI18n } from '../../i18n'
import styles from './bell.module.css'

// The bell in the top bar: how many things wait for you, the pending
// approvals (answerable right here) above the other employees who need you,
// and the switch for desktop notifications (the browser only asks for that
// permission from a click, so it lives here).
export default function AttentionBell() {
  const { queue, syncedAt } = useOffice()
  const { t } = useI18n()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [permission, setPermission] = useState<DesktopPermission>(desktopPermission)
  const [dismissed, setDismissed] = useState(desktopOfferDismissed)
  const rootRef = useRef<HTMLDivElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  function toggle() {
    // the user may have changed it in the browser's site settings meanwhile
    setPermission(desktopPermission())
    setOpen((value) => !value)
  }

  async function enableDesktop() {
    if (desktopPermission() === 'unsupported') return
    try {
      setPermission(await Notification.requestPermission())
    } catch {
      setPermission(desktopPermission())
    }
  }

  function skipDesktop() {
    dismissDesktopOffer()
    setDismissed(true)
  }

  function go(id: string) {
    setOpen(false)
    navigate(seatPath(id))
  }

  const count = queue.length
  const approvals = queue.flatMap((item) => (item.kind === 'approval' ? [item] : []))
  const others = queue.flatMap((item) => (item.kind === 'employee' ? [item.employee] : []))
  const onlyErrors = count > 0 && approvals.length === 0
    && others.every((employee) => deriveStatus(employee).key === 'error')
  const label = count > 0 ? t('topbar.bell.count', { count }) : t('topbar.bell.none')

  return (
    <div className={styles.root} ref={rootRef}>
      <button
        type="button"
        className={`${styles.bell} ${count > 0 ? styles.ringing : ''}`}
        onClick={toggle}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={label}
        title={label}
      >
        <BellIcon />
        {count > 0 && (
          <span className={`${styles.badge} ${onlyErrors ? styles.badgeError : ''}`} aria-hidden="true">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>

      {open && (
        <div id={panelId} className={styles.panel} role="dialog" aria-label={t('topbar.bell.title')}>
          <div className={styles.head}>
            <h2 className={styles.title}>{t('topbar.bell.title')}</h2>
            <span className={styles.count}>{count}</span>
          </div>

          {count === 0 ? (
            <p className={styles.empty}>{t('topbar.bell.empty')}</p>
          ) : (
            <ul className={styles.list}>
              {approvals.map((item) => (
                <li key={item.id} className={styles.approval}>
                  <ApprovalCard approval={item.approval} employee={item.employee} compact />
                </li>
              ))}
              {others.map((employee) => {
                const status = deriveStatus(employee)
                const since = employee.lastEventAt || employee.createdAt
                return (
                  <li key={employee.id}>
                    <button
                      type="button"
                      className={`${styles.item} ${styles[status.key]}`}
                      onClick={() => go(employee.id)}
                    >
                      <Avatar status={status.key} size={36} />
                      <span className={styles.itemText}>
                        <span className={styles.itemTop}>
                          <span className={styles.itemName}>{employee.name}</span>
                          {employee.title && <span className={styles.itemRole}>{employee.title}</span>}
                          <span className={styles.itemLabel}>{status.label}</span>
                        </span>
                        <span className={styles.itemDetail}>{status.detail}</span>
                      </span>
                      <time className={styles.itemTime} dateTime={since} title={formatFull(since)}>
                        {formatRelative(since, syncedAt ?? 0)}
                      </time>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          <div className={styles.desktop}>
            {permission === 'unsupported' && (
              <p className={styles.hint}>
                {t('topbar.bell.unsupported')}
              </p>
            )}
            {permission === 'denied' && (
              <p className={styles.hint}>
                {t('topbar.bell.denied')}
              </p>
            )}
            {permission === 'granted' && (
              <p className={styles.on}>
                <span className={styles.onDot} aria-hidden="true" />
                {t('topbar.bell.granted')}
              </p>
            )}
            {permission === 'default' && !dismissed && (
              <>
                <p className={styles.hint}>{t('topbar.bell.offer')}</p>
                <div className={styles.actions}>
                  <button type="button" className={styles.enable} onClick={enableDesktop}>{t('topbar.bell.enable')}</button>
                  <button type="button" className={styles.skip} onClick={skipDesktop}>{t('topbar.bell.skip')}</button>
                </div>
              </>
            )}
            {permission === 'default' && dismissed && (
              <button type="button" className={styles.skip} onClick={enableDesktop}>{t('topbar.bell.enable')}</button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function BellIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M10 20.5a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
