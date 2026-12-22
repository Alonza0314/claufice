import { useState, type FormEvent } from 'react'
import Button from '../../components/button/button'
import NotificationContainer from '../../components/notifications/NotificationContainer'
import { useNotifications } from '../../hooks/useNotifications'
import { api, extractErrorMessage } from '../../apiClient'
import { useNavigate } from 'react-router-dom'
import heroUrl from '../../assets/claufice-hero.jpg'
import styles from './login-page.module.css'

export default function LoginPage() {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  const { errors, successes, addError, addSuccess, removeNotification } = useNotifications()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsLoading(true)

    try {
      // the session cookies come with the answer; nothing to store here
      const response = await api.login({ username, password })
      addSuccess(response.data.message || '登入成功')
      navigate('/', { replace: true })
    } catch (error: unknown) {
      addError(extractErrorMessage(error, '登入失敗'))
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
        alt="Claude Office：Every session, a teammate. 一間由 AI 隊友組成的辦公室"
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
          <div className={styles.headerBlock}>
            <p className={styles.kicker}>
              claufice://login<span className={styles.cursor} aria-hidden="true">_</span>
            </p>
            <h1 className={styles.title}>歡迎回到辦公室</h1>
            <p className={styles.subtitle}>
              登入後就能看到每位 AI 隊友在做什麼、誰在等你，點進座位直接和他說話。
            </p>
          </div>

          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="username">帳號</label>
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
              <label className={styles.label} htmlFor="password">密碼</label>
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
                {isLoading ? '登入中…' : '進入辦公室 →'}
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
