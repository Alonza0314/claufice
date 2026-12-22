import { useEffect, useState } from 'react'
import Sidebar from '../../components/sidebar/Sidebar'
import { api } from '../../apiClient'
import styles from './home-page.module.css'

export default function HomePage() {
  const [username, setUsername] = useState('')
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

  return (
    <div className={styles.layout}>
      <Sidebar />

      <main className={styles.content}>
        <header className={styles.header}>
          <h2>Office</h2>
          <p>Your employees will show up here.</p>
          {username && <p>Signed in as {username}</p>}
        </header>
      </main>
    </div>
  )
}
