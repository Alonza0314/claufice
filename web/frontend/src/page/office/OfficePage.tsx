import { useCallback, type CSSProperties } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import TopBar from '../../components/topbar/TopBar'
import Button from '../../components/button/button'
import Avatar from '../../components/avatar/Avatar'
import { deriveStatus } from '../../components/employeeStatus/status'
import NotificationContainer from '../../components/notifications/NotificationContainer'
import { useNotifications } from '../../hooks/useNotifications'
import { useNow } from '../../hooks/useNow'
import { api, extractErrorMessage } from '../../apiClient'
import { currentLang, useI18n } from '../../i18n'
import { pollMs, startLimitReason, useOffice } from '../../office/officeContext'
import HireDialog, { type HireInput } from './HireDialog'
import SeatMap from './SeatMap'
import WaitingPanel from './WaitingPanel'
import ActivityLog from './ActivityLog'
import TeamList from './TeamList'
import heroUrl from '../../assets/claufice-hero.jpg'
import styles from './office-page.module.css'

function formatClock(ms: number): string {
  return new Date(ms).toLocaleTimeString(currentLang(), { hour12: false })
}

export default function OfficePage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { errors, successes, addError, removeNotification } = useNotifications()
  // the shared office watcher (OfficeProvider) reads the team for every page
  const {
    employees: team, loading, error, syncedAt, refresh, attention, queue, events, maxActive, active, live,
  } = useOffice()
  const employees = loading ? null : team
  // relative times tick on their own between reads
  const now = useNow(15_000)

  // the hire dialog lives in the URL (?hire=1), so the top bar can open it
  const hireOpen = searchParams.get('hire') === '1'

  const openHire = useCallback(() => {
    setSearchParams((params) => {
      const next = new URLSearchParams(params)
      next.set('hire', '1')
      return next
    })
  }, [setSearchParams])

  const closeHire = useCallback(() => {
    setSearchParams((params) => {
      const next = new URLSearchParams(params)
      next.delete('hire')
      return next
    }, { replace: true })
  }, [setSearchParams])

  async function handleCreate(input: HireInput) {
    try {
      const response = await api.createEmployee(input)
      void refresh()
      navigate(`/employees/${encodeURIComponent(response.data.id)}`)
    } catch (error: unknown) {
      addError(extractErrorMessage(error, t('office.hire.failed')))
      // the backend may have created the employee but failed to start them:
      // then they are in the list, and the dialog has done its job
      const list = await refresh()
      if (list?.some((employee) => employee.id === input.folder)) closeHire()
    }
  }

  const statuses = (employees ?? []).map((employee) => deriveStatus(employee).key)
  const total = statuses.length
  // a session that ended on its own (意外結束) is not at work
  const onDuty = (employees ?? []).filter((employee) => employee.running).length
  const working = statuses.filter((key) => key === 'working').length
  const needsYou = queue.length
  const failed = attention.filter((employee) => deriveStatus(employee).key === 'error').length
  const loaded = employees !== null
  const show = (value: number) => (loaded ? String(value) : '–')
  const dutyShare = total > 0 ? onDuty / total : 0

  return (
    <div className={styles.layout}>
      <NotificationContainer errors={errors} successes={successes} onClose={removeNotification} />
      <TopBar />

      <main className={styles.content}>
        <section className={styles.hero} aria-label={t('office.overview')}>
          {/* the headline is baked into the left of the image */}
          <figure className={styles.heroVisual}>
            <img
              className={styles.heroImage}
              src={heroUrl}
              alt={t('office.heroAlt')}
              width={1913}
              height={822}
            />
            <figcaption className={styles.heroHud} aria-hidden="true">
              <span className={styles.liveDot} />LIVE · ~/office
            </figcaption>
          </figure>

          <div className={styles.stats}>
            <div className={styles.statsHead}>
              <p className={styles.kickerDark}>// OFFICE STATUS</p>
              <p className={styles.sessions}>
                SESSIONS <strong>{show(onDuty)}</strong><span className={styles.sessionsTotal}>/{show(total)}</span>
              </p>
              <div
                className={styles.meter}
                role="meter"
                aria-label={t('office.onDutyMeter')}
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={onDuty}
              >
                <span className={styles.meterFill} style={{ '--share': dutyShare } as CSSProperties} />
              </div>
            </div>

            <dl className={styles.statGrid}>
              <div className={styles.stat}>
                <dt>{t('office.stat.employees')}</dt>
                <dd>{show(total)}</dd>
              </div>
              <div className={styles.stat}>
                <dt><span className={`${styles.statDot} ${styles.dotIdle}`} aria-hidden="true" />{t('office.stat.onDuty')}</dt>
                <dd>
                  {show(maxActive > 0 ? active : onDuty)}
                  {maxActive > 0 && <span className={styles.statLimit}>{t('office.stat.limit', { max: maxActive })}</span>}
                </dd>
              </div>
              <div className={styles.stat}>
                <dt><span className={`${styles.statDot} ${styles.dotWorking}`} aria-hidden="true" />{t('office.stat.working')}</dt>
                <dd>{show(working)}</dd>
              </div>
              <div className={`${styles.stat} ${needsYou > 0 ? styles.statAlert : ''}`}>
                <dt><span className={`${styles.statDot} ${styles.dotWaiting}`} aria-hidden="true" />{t('office.stat.needsYou')}</dt>
                <dd>
                  {show(needsYou)}
                  {failed > 0 && <span className={styles.statNote}>{t('office.stat.failed', { count: failed })}</span>}
                </dd>
              </div>
            </dl>

            <p className={styles.sync}>
              <span className={styles.syncDot} aria-hidden="true" />
              {syncedAt ? `SYNC ${formatClock(syncedAt)}` : 'SYNCING…'}
              <span className={styles.syncEvery}>
                {error
                  ? t('office.sync.failed', { error })
                  : live === 'open' ? t('office.sync.live') : t('office.sync.every', { seconds: pollMs / 1000 })}
              </span>
            </p>
          </div>
        </section>

        <div className={styles.board}>
          <div className={`${styles.areaFloor} ${loaded && total === 0 ? styles.areaFloorEmpty : ''}`}>
            {!loaded && <div className={styles.floorSkeleton} aria-busy="true" aria-label={t('office.loading')} />}

            {loaded && total === 0 && (
              <div className={styles.empty}>
                <div className={styles.emptyAvatar}>
                  <Avatar status="idle" size={120} />
                </div>
                <div className={styles.emptyBody}>
                  <p className={styles.kicker}>// 0 SESSIONS</p>
                  <h3 className={styles.emptyTitle}>{t('office.empty.title')}</h3>
                  <p className={styles.emptyText}>{t('office.empty.text')}</p>
                  <ul className={styles.emptyChips} aria-label={t('office.empty.chips')}>
                    <li>tmux session</li>
                    <li>{t('office.empty.chipFolder')}</li>
                    <li>{t('office.empty.chipStatus')}</li>
                  </ul>
                  <Button onClick={openHire}>{t('office.empty.hire')}</Button>
                </div>
              </div>
            )}

            {employees && total > 0 && <SeatMap employees={employees} now={now} onHire={openHire} />}
          </div>

          <div className={styles.areaQueue}>
            <WaitingPanel queue={queue} loading={!loaded} now={now} />
          </div>

          {employees && total > 0 && (
            <div className={styles.areaTeam}>
              <TeamList employees={employees} onHire={openHire} />
            </div>
          )}

          <div className={styles.areaLog}>
            <ActivityLog events={events} now={now} />
          </div>
        </div>
      </main>

      {hireOpen && (
        <HireDialog onClose={closeHire} onSubmit={handleCreate} limitReason={startLimitReason(maxActive, active)} />
      )}
    </div>
  )
}
