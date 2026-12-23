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
  shortSessionId,
} from '../../lib/employeeFormat'
import { useI18n } from '../../i18n'
import { permissionModeLabel } from '../office/permissionModes'
import DeleteFormerDialog from './DeleteFormerDialog'
import styles from './former-page.module.css'

function httpStatus(error: unknown): number | undefined {
  return (error as { response?: { status?: number } }).response?.status
}

// 離職員工: everyone dismissed, their folder under ~/office/.former. Rehire
// brings them back with their folder and conversation; delete is for good.
// Read on mount and after each action (nothing changes here on its own).
export default function FormerPage() {
  const { t } = useI18n()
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
      setLoadError(extractErrorMessage(error, t('former.loadFailed')))
    }
  }, [t])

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
        state: routeNotice(t('former.rehired', { name: former.name, folder: response.data.id })),
      })
    } catch (error: unknown) {
      const message = extractErrorMessage(error, t('former.rehireFailed'))
      if (httpStatus(error) === 500) {
        // hired, but claude did not start: they are back at their seat
        const list = await refreshOffice()
        if (list?.some((employee) => employee.id === former.employeeId)) {
          navigate(seatPath(former.employeeId), {
            state: routeNotice(t('former.rehiredStartFailed', { name: former.name, message }), 'error'),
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
        ? t('former.deletedWithTranscripts', { name: former.name })
        : t('former.deleted', { name: former.name }))
      await load()
      return null
    } catch (error: unknown) {
      // 409: the conversation records are shared with a current employee
      return extractErrorMessage(error, t('former.deleteFailed'))
    }
  }

  const loaded = formers !== null
  const count = formers?.length ?? 0
  const [metaBefore, metaAfter = ''] = t('former.meta').split('{path}')
  const [takenBefore, takenAfter = ''] = t('former.taken').split('{path}')

  return (
    <div className={styles.layout}>
      <NotificationContainer errors={errors} successes={successes} onClose={removeNotification} />
      <TopBar />

      <main className={styles.content}>
        <header className={styles.head}>
          <div>
            <p className={styles.kicker}>// FORMER</p>
            <h1 className={styles.title}>
              {t('former.title')}
              {loaded && <span className={styles.count}>{count}</span>}
            </h1>
          </div>
          <p className={styles.meta}>
            {metaBefore}<code>~/office/.former/</code>{metaAfter}
          </p>
        </header>

        {loadError && (
          <p className={styles.loadError} role="alert">
            {loadError}
            <button type="button" className={styles.retry} onClick={() => void load()}>{t('common.retry')}</button>
          </p>
        )}

        {!loaded && !loadError && (
          <ul className={styles.list} aria-busy="true" aria-label={t('former.loading')}>
            {[0, 1].map((key) => <li key={key} className={styles.skeleton} />)}
          </ul>
        )}

        {loaded && count === 0 && (
          <div className={styles.empty}>
            <Avatar status="idle" size={96} />
            <div>
              <p className={styles.kicker}>// 0 FORMER</p>
              <h2 className={styles.emptyTitle}>{t('former.empty.title')}</h2>
              <p className={styles.emptyText}>
                {t('former.empty.text')}
              </p>
              <Link to="/" className={styles.backLink}>{t('former.empty.back')}</Link>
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
                    <dt>{t('former.dismissedAt')}</dt>
                    <dd title={formatFull(former.dismissedAt)}>
                      {formatDate(former.dismissedAt)}
                      <span className={styles.sub}>{formatRelative(former.dismissedAt, now)}</span>
                    </dd>
                  </div>
                  <div className={styles.fact}>
                    <dt>{t('former.createdAt')}</dt>
                    <dd title={formatFull(former.createdAt)}>{formatDate(former.createdAt)}</dd>
                  </div>
                  <div className={styles.fact}>
                    <dt>{t('former.size')}</dt>
                    <dd>{formatBytes(former.sizeBytes)}</dd>
                  </div>
                  <div className={styles.fact}>
                    <dt>{t('former.session')}</dt>
                    <dd title={former.sessionId || undefined}>
                      {former.sessionId ? shortSessionId(former.sessionId) : '—'}
                      <span className={styles.sub}>{permissionModeLabel(former.permissionMode)}</span>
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
                    {rehiring === former.id ? t('former.rehiring') : t('former.rehire')}
                  </button>
                  <button
                    type="button"
                    className={styles.purge}
                    onClick={() => setDeleting(former)}
                    disabled={rehiring !== null}
                  >
                    {t('former.delete')}
                  </button>
                  {!former.canRehire && (
                    <p id={`${former.id}-why`} className={styles.why}>
                      {takenBefore}<code>~/office/{former.employeeId}</code>{takenAfter}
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
