import { useState, type FormEvent } from 'react'
import Button from '../../components/button/button'
import NotificationContainer from '../../components/notifications/NotificationContainer'
import { useNotifications } from '../../hooks/useNotifications'
import { api, extractErrorMessage } from '../../apiClient'
import { useNavigate } from 'react-router-dom'
import heroUrl from '../../assets/claufice-hero.jpg'
import LanguageSwitch from '../../components/languageSwitch/LanguageSwitch'
import { useI18n } from '../../i18n'
import styles from './login-page.module.css'

export default function LoginPage() {
  const navigate = useNavigate()
  const { t } = useI18n()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  const { errors, successes, addError, addSuccess, removeNotification } = useNotifications()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsLoading(true)

    try {
      // the session cookies come with the answer; nothing to store here
      await api.login({ username, password })
      addSuccess(t('login.success'))
      navigate('/', { replace: true })
    } catch (error: unknown) {
      addError(extractErrorMessage(error, t('login.failed')))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className={styles.page}>
      <NotificationContainer
        errors={errors}
        successes={successes}
        onClose={removeNotification}
      />

      {/* the main visual fills the page; its title "Claude Office / Every
          session, a teammate." is part of the image (left side) */}
      <img
        className={styles.backdrop}
        src={heroUrl}
        alt={t('login.heroAlt')}
        width={1913}
        height={822}
      />
      <div className={styles.veil} aria-hidden="true" />
      <div className={styles.hud} aria-hidden="true">
        <span className={styles.hudItem}><span className={styles.hudDot} />tmux sessions</span>
        <span className={styles.hudItem}>hooks → live status</span>
        <span className={styles.hudItem}>web terminal</span>
      </div>

      <div className={styles.shell}>
        <main className={styles.card}>
          <LanguageSwitch className={styles.lang} />
          <div className={styles.headerBlock}>
            <p className={styles.kicker}>
              claufice://login<span className={styles.cursor} aria-hidden="true">_</span>
            </p>
            <h1 className={styles.title}>{t('login.title')}</h1>
            <p className={styles.subtitle}>
              {t('login.subtitle')}
            </p>
          </div>

          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="username">{t('login.username')}</label>
              <input
                id="username"
                className={styles.input}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                autoCapitalize="off"
                spellCheck={false}
                required
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="password">{t('login.password')}</label>
              <input
                id="password"
                type="password"
                className={styles.input}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </div>

            <div className={styles.actionRow}>
              <Button type="submit" disabled={isLoading}>
                {isLoading ? t('login.signingIn') : t('login.submit')}
              </Button>
            </div>
          </form>

          <p className={styles.footnote}>
            <span className={styles.footDot} aria-hidden="true" />
            secure session · HttpOnly cookie
          </p>
        </main>
      </div>
    </div>
  )
}
