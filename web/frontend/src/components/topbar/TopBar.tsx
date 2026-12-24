import { useEffect, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { api } from '../../apiClient'
import { forgetSession } from '../../auth/session'
import AttentionBell from './AttentionBell'
import LanguageSwitch from '../languageSwitch/LanguageSwitch'
import { useI18n } from '../../i18n'
import { useOffice } from '../../office/officeContext'
import styles from './topbar.module.css'

// The bar on top of every signed-in page: brand, navigation, "新增員工"
// (opens the hire dialog on the office page: /?hire=1), the bell of who
// needs you, the account and sign-out. `children` go in the middle (e.g. a page's breadcrumb).
export default function TopBar({ children }: { children?: React.ReactNode }) {
  const navigate = useNavigate()
  const { t } = useI18n()
  const [username, setUsername] = useState('')
  const { maxActive, active, loading } = useOffice()
  const full = maxActive > 0 && active >= maxActive

  useEffect(() => {
    let cancelled = false
    api.getMe()
      .then((response) => {
        if (!cancelled) setUsername(response.data.username)
      })
      .catch(() => {
        // a 401 is handled by apiClient (back to /login)
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function handleLogout() {
    // the backend deletes the session cookies; sign out locally even if it
    // can't be reached
    try {
      await api.logout()
    } catch {
      // ignored
    }
    forgetSession()
    navigate('/login', { replace: true })
  }

  return (
    <header className={styles.bar}>
      <div className={styles.inner}>
        <Link to="/" className={styles.brand} aria-label={t('topbar.home')}>
          <img src="/favicon.svg" alt="" width={34} height={34} className={styles.logo} />
          <span className={styles.brandText}>
            <span className={styles.brandName}>Claude Office</span>
            <span className={styles.brandTag}>{__APP_VERSION__}</span>
          </span>
        </Link>

        <nav className={styles.nav} aria-label={t('topbar.nav')}>
          <NavLink to="/" end className={({ isActive }) => `${styles.navItem} ${isActive ? styles.active : ''}`}>
            {t('topbar.office')}
          </NavLink>
          <NavLink to="/former" className={({ isActive }) => `${styles.navItem} ${isActive ? styles.active : ''}`}>
            {t('topbar.former')}
          </NavLink>
        </nav>

        <div className={styles.middle}>{children}</div>

        <div className={styles.actions}>
          {!loading && maxActive > 0 && (
            <span
              className={`${styles.quota} ${full ? styles.quotaFull : ''}`}
              title={full ? t('topbar.quotaFull') : t('topbar.quotaHint')}
            >
              {t('topbar.atWork')} <strong>{active} / {maxActive}</strong>
            </span>
          )}
          <Link to="/?hire=1" className={styles.hire}>
            <span aria-hidden="true">＋</span> {t('topbar.hire')}
          </Link>
          <AttentionBell />
          <LanguageSwitch tone="dark" className={styles.lang} />
          {username && (
            <span className={styles.user} title={t('topbar.account')}>
              <span className={styles.userDot} aria-hidden="true" />
              {username}
            </span>
          )}
          <button type="button" className={styles.logout} onClick={handleLogout}>
            {t('topbar.logout')}
          </button>
        </div>
      </div>
    </header>
  )
}
