import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import TopBar from '../../components/topbar/TopBar'
import Avatar from '../../components/avatar/Avatar'
import NotificationContainer from '../../components/notifications/NotificationContainer'
import { useNotifications } from '../../hooks/useNotifications'
import { routeNotice, useRouteNotice } from '../../hooks/useRouteNotice'
import { api, extractErrorMessage } from '../../apiClient'
import type { FormerEmployee } from '../../api'
import { useOffice } from '../../office/officeContext'
import { seatPath } from '../../office/attention'
import {
  formatBytes,
  formatDate,
  formatFull,
  formatRelative,
  permissionLabel,
  shortSessionId,
} from '../../lib/employeeFormat'
import DeleteFormerDialog from './DeleteFormerDialog'
import styles from './former-page.module.css'

function httpStatus(error: unknown): number | undefined {
  return (error as { response?: { status?: number } }).response?.status
}

// 離職員工: everyone dismissed, their folder under ~/office/.former. Rehire
// brings them back with their folder and conversation; delete is for good.
// Read on mount and after each action (nothing changes here on its own).
export default function FormerPage() {
  const navigate = useNavigate()
  const { errors, successes, addError, addSuccess, removeNotification } = useNotifications()
  // e.g. "已解僱 …" from the seat
  useRouteNotice(addSuccess, addError)
  const { refresh: refreshOffice } = useOffice()
  const [formers, setFormers] = useState<FormerEmployee[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [rehiring, setRehiring] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<FormerEmployee | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const load = useCallback(async () => {
    try {
      const response = await api.listFormer()
      setFormers(response.data.former ?? [])
      setLoadError(null)
      setNow(Date.now())
    } catch (error: unknown) {
      setLoadError(extractErrorMessage(error, '讀不到離職員工名單'))
    }
  }, [])

  useEffect(() => {
    // in a timer, so no state is set in the effect body itself
    const first = setTimeout(() => void load(), 0)
    return () => clearTimeout(first)
  }, [load])

  async function handleRehire(former: FormerEmployee) {
    if (rehiring) return
    setRehiring(former.id)
    try {
      const response = await api.rehireEmployee(former.id)
      void refreshOffice()
      navigate(seatPath(response.data.id), {
        state: routeNotice(`歡迎回來，${former.name}！資料夾回到 ~/office/${response.data.id}`),
      })
    } catch (error: unknown) {
      const message = extractErrorMessage(error, '重新聘用失敗')
      if (httpStatus(error) === 500) {
        // hired, but claude did not start: they are back at their seat
        const list = await refreshOffice()
        if (list?.some((employee) => employee.id === former.employeeId)) {
          navigate(seatPath(former.employeeId), {
            state: routeNotice(`已重新聘用 ${former.name}，但上班失敗：${message}`, 'error'),
          })
          return
        }
      }
      addError(message)
      await load()
      setRehiring(null)
    }
  }

  async function handleDelete(former: FormerEmployee, purgeTranscripts: boolean): Promise<string | null> {
    try {
      await api.deleteFormer(former.id, { confirm: former.employeeId, purgeTranscripts })
      setDeleting(null)
      addSuccess(purgeTranscripts
        ? `已永久刪除 ${former.name} 的資料夾和對話紀錄`
        : `已永久刪除 ${former.name} 的資料夾`)
      await load()
      return null
    } catch (error: unknown) {
      // 409: the conversation records are shared with a current employee
      return extractErrorMessage(error, '刪除失敗')
    }
  }

  const loaded = formers !== null
  const count = formers?.length ?? 0

  return (
    <div className={styles.layout}>
      <NotificationContainer errors={errors} successes={successes} onClose={removeNotification} />
      <TopBar />

      <main className={styles.content}>
        <header className={styles.head}>
          <div>
            <p className={styles.kicker}>// FORMER</p>
            <h1 className={styles.title}>
              離職員工
              {loaded && <span className={styles.count}>{count}</span>}
            </h1>
          </div>
          <p className={styles.meta}>
            解僱的員工資料夾都在 <code>~/office/.former/</code>，重新聘用會帶著原本的資料夾和對話回來
          </p>
        </header>

        {loadError && (
          <p className={styles.loadError} role="alert">
            {loadError}
            <button type="button" className={styles.retry} onClick={() => void load()}>重試</button>
          </p>
        )}

        {!loaded && !loadError && (
          <ul className={styles.list} aria-busy="true" aria-label="載入中">
            {[0, 1].map((key) => <li key={key} className={styles.skeleton} />)}
          </ul>
        )}

        {loaded && count === 0 && (
          <div className={styles.empty}>
            <Avatar status="idle" size={96} />
            <div>
              <p className={styles.kicker}>// 0 FORMER</p>
              <h2 className={styles.emptyTitle}>還沒有離職員工</h2>
              <p className={styles.emptyText}>
                大家都還在崗位上。解僱的員工會出現在這裡，資料夾和對話都會保留，隨時可以請回來。
              </p>
              <Link to="/" className={styles.backLink}>← 回到辦公室</Link>
            </div>
          </div>
        )}

        {formers && count > 0 && (
          <ul className={styles.list}>
            {formers.map((former, index) => (
              <li
                key={former.id}
                className={styles.card}
                style={{ animationDelay: `${Math.min(index, 12) * 45}ms` }}
              >
                <div className={styles.who}>
                  <Avatar status="offline" size={56} />
                  <div className={styles.whoText}>
                    <p className={styles.name}>
                      {former.name}
                      {former.title && <span className={styles.role}>{former.title}</span>}
                    </p>
                    <code className={styles.path} title={`~/office/.former/${former.id}`}>
                      ~/office/.former/{former.id}
                    </code>
                  </div>
                </div>

                <dl className={styles.facts}>
                  <div className={styles.fact}>
                    <dt>解僱日</dt>
                    <dd title={formatFull(former.dismissedAt)}>
                      {formatDate(former.dismissedAt)}
                      <span className={styles.sub}>{formatRelative(former.dismissedAt, now)}</span>
                    </dd>
                  </div>
                  <div className={styles.fact}>
                    <dt>入職日</dt>
                    <dd title={formatFull(former.createdAt)}>{formatDate(former.createdAt)}</dd>
                  </div>
                  <div className={styles.fact}>
                    <dt>大小</dt>
                    <dd>{formatBytes(former.sizeBytes)}</dd>
                  </div>
                  <div className={styles.fact}>
                    <dt>Session</dt>
                    <dd title={former.sessionId || undefined}>
                      {former.sessionId ? shortSessionId(former.sessionId) : '—'}
                      <span className={styles.sub}>{permissionLabel(former.permissionMode)}</span>
                    </dd>
                  </div>
                </dl>

                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.rehire}
                    onClick={() => void handleRehire(former)}
                    disabled={!former.canRehire || rehiring !== null}
                    aria-describedby={former.canRehire ? undefined : `${former.id}-why`}
                  >
                    {rehiring === former.id ? '聘用中…' : '重新聘用'}
                  </button>
                  <button
                    type="button"
                    className={styles.purge}
                    onClick={() => setDeleting(former)}
                    disabled={rehiring !== null}
                  >
                    永久刪除
                  </button>
                  {!former.canRehire && (
                    <p id={`${former.id}-why`} className={styles.why}>
                      已經有同名的員工或資料夾 <code>~/office/{former.employeeId}</code>
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>

      {deleting && (
        <DeleteFormerDialog
          former={deleting}
          onClose={() => setDeleting(null)}
          onConfirm={(purge) => handleDelete(deleting, purge)}
        />
      )}
    </div>
  )
}
